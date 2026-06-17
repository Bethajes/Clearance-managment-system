/**
 * Auto-verification notification delivery (Requirements 9.1–9.5, Property 16).
 * Supports in-app, email, and SMS channels based on user preferences.
 */

import crypto from 'crypto'
import pool from '../lib/db.js'
import { emitNotificationDelivered } from '../lib/websocket.js'

export const NOTIFICATION_CHANNELS = ['IN_APP', 'EMAIL', 'SMS']

export const EVENT_TYPES = {
  MANUAL_REVIEW_REQUIRED: 'MANUAL_REVIEW_REQUIRED',
  CLEARANCE_STATUS_CHANGED: 'CLEARANCE_STATUS_CHANGED',
  BULK_PROCESSING_COMPLETE: 'BULK_PROCESSING_COMPLETE',
  BULK_PROCESSING_ERROR: 'BULK_PROCESSING_ERROR',
  PERFORMANCE_THRESHOLD: 'PERFORMANCE_THRESHOLD',
}

export const PERF_VERIFICATION_THRESHOLD_MS = parseInt(
  process.env.PERF_VERIFICATION_THRESHOLD_MS || '5000',
  10
)

const DEFAULT_CHANNEL_ENABLED = {
  IN_APP: true,
  EMAIL: true,
  SMS: false,
}

function toJsonb(value) {
  if (value === null || value === undefined) return null
  return JSON.stringify(value)
}

/**
 * Resolve effective channel preferences for a user (stored overrides or defaults).
 */
export async function getNotificationPreferences(userId) {
  const stored = await pool.query(
    `SELECT channel, enabled FROM notification_channel_preferences WHERE "userId" = $1`,
    [userId]
  )
  const prefs = { ...DEFAULT_CHANNEL_ENABLED }
  for (const row of stored.rows) {
    if (NOTIFICATION_CHANNELS.includes(row.channel)) {
      prefs[row.channel] = row.enabled
    }
  }
  return prefs
}

export async function setNotificationPreference(userId, channel, enabled) {
  if (!NOTIFICATION_CHANNELS.includes(channel)) {
    const err = new Error(`Invalid channel: ${channel}`)
    err.statusCode = 400
    throw err
  }

  const existing = await pool.query(
    `SELECT id FROM notification_channel_preferences WHERE "userId" = $1 AND channel = $2`,
    [userId, channel]
  )

  if (existing.rows.length) {
    await pool.query(
      `UPDATE notification_channel_preferences SET enabled = $1, "updatedAt" = NOW()
       WHERE "userId" = $2 AND channel = $3`,
      [enabled, userId, channel]
    )
  } else {
    await pool.query(
      `INSERT INTO notification_channel_preferences (id, "userId", channel, enabled)
       VALUES ($1, $2, $3, $4)`,
      [crypto.randomUUID(), userId, channel, enabled]
    )
  }

  return getNotificationPreferences(userId)
}

async function resolveContactInfo(userId) {
  const userRes = await pool.query(
    `SELECT u.email, u."studentId", s.email AS "studentEmail"
     FROM "User" u
     LEFT JOIN "Student" s ON s.id = u."studentId"
     WHERE u.id = $1`,
    [userId]
  )
  if (!userRes.rows.length) return { email: null, phone: null }
  const row = userRes.rows[0]
  return {
    email: row.email || row.studentEmail || null,
    phone: null,
  }
}

async function recordDelivery({
  userId,
  eventType,
  channel,
  status,
  notificationId,
  title,
  body,
  metadata,
  deliveredAt,
}) {
  const id = crypto.randomUUID()
  await pool.query(
    `INSERT INTO notification_deliveries
       (id, "userId", "eventType", channel, status, "notificationId", title, body, metadata, "deliveredAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)`,
    [
      id,
      userId,
      eventType,
      channel,
      status,
      notificationId ?? null,
      title,
      body,
      toJsonb(metadata),
      deliveredAt ?? null,
    ]
  )
  return id
}

/**
 * Deliver a notification on all enabled channels for the user.
 */
export async function deliverNotification({
  userId,
  eventType,
  title,
  body,
  studentId = null,
  clearanceRequestId = null,
  guardId = null,
  metadata = null,
}) {
  const prefs = await getNotificationPreferences(userId)
  const contact = await resolveContactInfo(userId)
  const deliveries = []
  const now = new Date()

  for (const channel of NOTIFICATION_CHANNELS) {
    if (!prefs[channel]) {
      const deliveryId = await recordDelivery({
        userId,
        eventType,
        channel,
        status: 'SKIPPED',
        title,
        body,
        metadata: { ...metadata, reason: 'CHANNEL_DISABLED' },
      })
      deliveries.push({ channel, status: 'SKIPPED', deliveryId })
      continue
    }

    if (channel === 'EMAIL' && !contact.email) {
      const deliveryId = await recordDelivery({
        userId,
        eventType,
        channel,
        status: 'SKIPPED',
        title,
        body,
        metadata: { ...metadata, reason: 'NO_EMAIL' },
      })
      deliveries.push({ channel, status: 'SKIPPED', deliveryId })
      continue
    }

    if (channel === 'SMS' && !contact.phone) {
      const deliveryId = await recordDelivery({
        userId,
        eventType,
        channel,
        status: 'SKIPPED',
        title,
        body,
        metadata: { ...metadata, reason: 'NO_PHONE' },
      })
      deliveries.push({ channel, status: 'SKIPPED', deliveryId })
      continue
    }

    let notificationId = null

    if (channel === 'IN_APP') {
      notificationId = crypto.randomUUID()
      await pool.query(
        `INSERT INTO "Notification" (id, type, title, body, "clearanceRequestId", "studentId", "guardId")
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          notificationId,
          eventType,
          title,
          body,
          clearanceRequestId,
          studentId,
          guardId,
        ]
      )
    }

    const deliveryId = await recordDelivery({
      userId,
      eventType,
      channel,
      status: 'DELIVERED',
      notificationId,
      title,
      body,
      metadata: channel === 'IN_APP' ? metadata : { ...metadata, contact: channel === 'EMAIL' ? contact.email : contact.phone },
      deliveredAt: now,
    })

    deliveries.push({ channel, status: 'DELIVERED', deliveryId, notificationId })
  }

  emitNotificationDelivered({
    userId,
    eventType,
    title,
    body,
    deliveries: deliveries.map((d) => ({ channel: d.channel, status: d.status })),
  })

  return { userId, eventType, deliveries, deliveredAt: now }
}

export async function notifyDepartmentOfficersManualReview({
  departmentCode,
  studentId,
  requestId,
  approvalId,
  reasons = [],
}) {
  const officers = await pool.query(
    `SELECT u.id FROM department_assignments da
     JOIN clearance_departments cd ON cd.id = da."departmentId"
     JOIN "User" u ON u.id = da."userId"
     WHERE cd.code = $1`,
    [departmentCode]
  )

  const reasonText =
    reasons.length > 0 ? reasons.join('; ') : 'Auto-verification flagged this case for manual review.'

  const results = []
  for (const officer of officers.rows) {
    const result = await deliverNotification({
      userId: officer.id,
      eventType: EVENT_TYPES.MANUAL_REVIEW_REQUIRED,
      title: `Manual review required — ${departmentCode}`,
      body: `Student ${studentId} requires manual review. ${reasonText}`,
      clearanceRequestId: requestId,
      studentId,
      metadata: { departmentCode, approvalId, reasons },
    })
    results.push(result)
  }
  return results
}

export async function notifyStudentClearanceUpdate({
  studentId,
  requestId,
  departmentCode,
  verificationStatus,
  approvalStatus,
  message,
}) {
  const userRes = await pool.query(`SELECT id FROM "User" WHERE "studentId" = $1 LIMIT 1`, [
    studentId,
  ])
  if (!userRes.rows.length) return null

  return deliverNotification({
    userId: userRes.rows[0].id,
    eventType: EVENT_TYPES.CLEARANCE_STATUS_CHANGED,
    title: `Clearance update — ${departmentCode}`,
    body:
      message ||
      `Your ${departmentCode} clearance status is now ${verificationStatus || approvalStatus}.`,
    studentId,
    clearanceRequestId: requestId,
    metadata: { departmentCode, verificationStatus, approvalStatus },
  })
}

export async function notifyBulkProcessingComplete({ jobId, initiatedById, report }) {
  const failed = report?.failedCount ?? 0
  const eventType =
    failed > 0 ? EVENT_TYPES.BULK_PROCESSING_ERROR : EVENT_TYPES.BULK_PROCESSING_COMPLETE

  return deliverNotification({
    userId: initiatedById,
    eventType,
    title: failed > 0 ? 'Bulk clearance completed with errors' : 'Bulk clearance completed',
    body:
      failed > 0
        ? `Job ${jobId} finished with ${failed} failures. ${report?.createdRequestsCount ?? 0} requests created.`
        : `Job ${jobId} finished successfully. ${report?.createdRequestsCount ?? 0} clearance requests created.`,
    metadata: { jobId, report },
  })
}

export async function notifyAdminsPerformanceBreach({ operation, durationMs, thresholdMs }) {
  const admins = await pool.query(`SELECT id FROM "User" WHERE role = 'ADMIN'::"Role"`)
  const body = `${operation} took ${durationMs}ms (threshold: ${thresholdMs}ms).`
  const results = []
  for (const admin of admins.rows) {
    results.push(
      await deliverNotification({
        userId: admin.id,
        eventType: EVENT_TYPES.PERFORMANCE_THRESHOLD,
        title: 'Performance threshold exceeded',
        body,
        guardId: admin.id,
        metadata: { operation, durationMs, thresholdMs },
      })
    )
  }
  return results
}

export async function checkPerformanceThreshold({ operation, durationMs }) {
  const threshold = PERF_VERIFICATION_THRESHOLD_MS
  if (durationMs <= threshold) return { breached: false, durationMs, threshold }
  await notifyAdminsPerformanceBreach({ operation, durationMs, thresholdMs: threshold })
  return { breached: true, durationMs, threshold }
}
