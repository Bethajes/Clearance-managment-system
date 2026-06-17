/**
 * Override pattern monitoring (Requirements 8.3, 8.4, Property 15).
 */

import pool from '../lib/db.js'
import { deliverNotification } from './verificationNotification.service.js'

export const OVERRIDE_THRESHOLDS = {
  WINDOW_DAYS: parseInt(process.env.OVERRIDE_WINDOW_DAYS || '7', 10),
  OFFICER_MAX: parseInt(process.env.OFFICER_OVERRIDE_THRESHOLD || '5', 10),
  DEPARTMENT_MAX: parseInt(process.env.DEPARTMENT_OVERRIDE_THRESHOLD || '15', 10),
}

export async function countOverridesInWindow({ performedById, departmentCode }) {
  const windowStart = new Date(Date.now() - OVERRIDE_THRESHOLDS.WINDOW_DAYS * 24 * 60 * 60 * 1000)

  const officerRes = performedById
    ? await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM verification_audit_logs
         WHERE action = 'MANUAL_OVERRIDE' AND "performedById" = $1 AND "createdAt" >= $2`,
        [performedById, windowStart]
      )
    : { rows: [{ cnt: 0 }] }

  const deptRes = departmentCode
    ? await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM verification_audit_logs
         WHERE action = 'MANUAL_OVERRIDE' AND "departmentCode" = $1 AND "createdAt" >= $2`,
        [departmentCode, windowStart]
      )
    : { rows: [{ cnt: 0 }] }

  return {
    officerCount: officerRes.rows[0].cnt,
    departmentCount: deptRes.rows[0].cnt,
    windowDays: OVERRIDE_THRESHOLDS.WINDOW_DAYS,
  }
}

async function notifyAdminsOfOverrideAlert(alert) {
  const admins = await pool.query(`SELECT id FROM "User" WHERE role = 'ADMIN'::"Role"`)
  for (const admin of admins.rows) {
    await deliverNotification({
      userId: admin.id,
      eventType: 'OVERRIDE_PATTERN_ALERT',
      title: 'Override pattern alert',
      body: alert.message,
      guardId: admin.id,
      metadata: { alertType: alert.type },
    })
  }
}

/**
 * After an override, check thresholds and generate admin alerts if exceeded.
 */
export async function checkOverridePatterns({ performedById, departmentCode, officerName }) {
  const counts = await countOverridesInWindow({ performedById, departmentCode })
  const alerts = []
  let requiresAdministrativeReview = false

  if (counts.officerCount >= OVERRIDE_THRESHOLDS.OFFICER_MAX) {
    requiresAdministrativeReview = true
    const message =
      `Officer ${officerName || performedById} has performed ${counts.officerCount} manual overrides ` +
      `in the last ${counts.windowDays} days (threshold: ${OVERRIDE_THRESHOLDS.OFFICER_MAX}). ` +
      `Administrative review recommended.`
    alerts.push({ type: 'OFFICER_THRESHOLD', message, count: counts.officerCount })
    await notifyAdminsOfOverrideAlert({ message, type: 'OFFICER_THRESHOLD' })
  }

  if (counts.departmentCount >= OVERRIDE_THRESHOLDS.DEPARTMENT_MAX) {
    requiresAdministrativeReview = true
    const message =
      `Department ${departmentCode} has recorded ${counts.departmentCount} manual overrides ` +
      `in the last ${counts.windowDays} days (threshold: ${OVERRIDE_THRESHOLDS.DEPARTMENT_MAX}). ` +
      `Administrative review recommended.`
    alerts.push({ type: 'DEPARTMENT_THRESHOLD', message, count: counts.departmentCount })
    await notifyAdminsOfOverrideAlert({ message, type: 'DEPARTMENT_THRESHOLD' })
  }

  return {
    ...counts,
    thresholds: OVERRIDE_THRESHOLDS,
    alerts,
    requiresAdministrativeReview,
  }
}
