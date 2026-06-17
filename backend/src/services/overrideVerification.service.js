/**
 * Manual override of auto-verification results (Requirements 8.1, 8.2, 8.5).
 */

import pool from '../lib/db.js'
import crypto from 'crypto'
import { logManualOverride } from './verificationAudit.service.js'
import { recomputeRequestStatusViaPool } from './autoVerification.pool.js'
import { emitVerificationStatusChanged } from '../lib/websocket.js'
import { checkOverridePatterns } from './overrideMonitoring.service.js'

function parseJsonField(value) {
  if (value == null) return null
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

/**
 * Apply a manual override to a clearance approval.
 * @param {string} approvalId
 * @param {{ justification: string, decision: 'APPROVE'|'REJECT', performedById: string, role: string }} options
 */
export async function applyManualOverrideViaPool(approvalId, { justification, decision, performedById, role }) {
  const trimmedJustification = String(justification ?? '').trim()
  if (!trimmedJustification) {
    const err = new Error('A non-empty justification is required for manual override')
    err.statusCode = 400
    throw err
  }

  const normalizedDecision = String(decision ?? '').toUpperCase()
  if (!['APPROVE', 'REJECT'].includes(normalizedDecision)) {
    const err = new Error('decision must be APPROVE or REJECT')
    err.statusCode = 400
    throw err
  }

  const approvalRes = await pool.query(
    `SELECT ca.id, ca.status, ca."departmentId", ca."requestId",
            ca."verificationStatus", ca."verificationResult", ca."autoApproved",
            ca."needsManualReview", ca."reviewReasons",
            cd.code AS "departmentCode", cd.name AS "departmentName",
            cr."studentId", cr.blocked, cr."blockedReason"
     FROM clearance_approvals ca
     JOIN clearance_departments cd ON cd.id = ca."departmentId"
     JOIN clearance_requests cr ON cr.id = ca."requestId"
     WHERE ca.id = $1`,
    [approvalId]
  )

  if (!approvalRes.rows.length) {
    const err = new Error('Clearance approval not found')
    err.statusCode = 404
    throw err
  }

  const approval = approvalRes.rows[0]

  if (approval.blocked) {
    const err = new Error(
      approval.blockedReason || 'Clearance request is blocked due to laptop security'
    )
    err.statusCode = 403
    err.code = 'CLEARANCE_BLOCKED'
    throw err
  }

  if (approval.status === 'APPROVED' || approval.status === 'REJECTED') {
    const err = new Error('This approval has already been acted upon')
    err.statusCode = 409
    throw err
  }

  if (role !== 'ADMIN') {
    const assignment = await pool.query(
      `SELECT id FROM department_assignments WHERE "departmentId" = $1 AND "userId" = $2`,
      [approval.departmentId, performedById]
    )
    if (!assignment.rows.length) {
      const err = new Error('You are not assigned to this department')
      err.statusCode = 403
      throw err
    }
  }

  const originalResult = parseJsonField(approval.verificationResult) ?? {
    verificationStatus: approval.verificationStatus,
    autoApproved: approval.autoApproved,
    needsManualReview: approval.needsManualReview,
    reviewReasons: parseJsonField(approval.reviewReasons),
  }

  const manualVerificationStatus =
    normalizedDecision === 'APPROVE' ? 'AUTO_APPROVED' : 'REJECTED'
  const newApprovalStatus = normalizedDecision === 'APPROVE' ? 'APPROVED' : 'REJECTED'

  const updatedVerificationResult = {
    ...originalResult,
    manualOverride: {
      decision: normalizedDecision,
      justification: trimmedJustification,
      performedById,
      performedAt: new Date().toISOString(),
      originalVerificationStatus: approval.verificationStatus,
      originalAutoApproved: approval.autoApproved,
    },
    verificationStatus: manualVerificationStatus,
    autoApproved: false,
    needsManualReview: false,
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    await client.query(
      `UPDATE clearance_approvals
       SET status = $1::"DepartmentApprovalStatus",
           "approverId" = $2,
           "actedAt" = NOW(),
           comment = $3,
           "autoApproved" = false,
           "needsManualReview" = false,
           "verificationStatus" = $4::"AutoVerificationStatus",
           "verificationResult" = $5::jsonb,
           "verificationFailureReasons" = NULL
       WHERE id = $6`,
      [
        newApprovalStatus,
        performedById,
        trimmedJustification,
        manualVerificationStatus,
        JSON.stringify(updatedVerificationResult),
        approvalId,
      ]
    )

    if (normalizedDecision === 'REJECT') {
      await client.query(
        `UPDATE clearance_requests SET status = 'REJECTED' WHERE id = $1`,
        [approval.requestId]
      )
    }

    await client.query(
      `INSERT INTO clearance_audit_logs (id, "requestId", action, "performedById", meta)
       VALUES ($1, $2, 'MANUAL_OVERRIDE', $3, $4)`,
      [
        crypto.randomUUID(),
        approval.requestId,
        performedById,
        JSON.stringify({
          approvalId,
          departmentCode: approval.departmentCode,
          decision: normalizedDecision,
          justification: trimmedJustification,
          originalVerificationStatus: approval.verificationStatus,
        }),
      ]
    )

    const notifType =
      normalizedDecision === 'APPROVE' ? 'CLEARANCE_APPROVED' : 'CLEARANCE_REJECTED'
    const notifTitle =
      normalizedDecision === 'APPROVE' ? 'Clearance Override Approved' : 'Clearance Override Rejected'
    await client.query(
      `INSERT INTO "Notification" (id, type, title, body, "clearanceRequestId", "studentId")
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        crypto.randomUUID(),
        notifType,
        notifTitle,
        `${approval.departmentName}: ${trimmedJustification}`,
        approval.requestId,
        approval.studentId,
      ]
    )

    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  let requestStatus
  if (normalizedDecision === 'APPROVE') {
    requestStatus = await recomputeRequestStatusViaPool(approval.requestId)
  } else {
    requestStatus = 'REJECTED'
  }

  const officerRes = await pool.query(`SELECT name FROM "User" WHERE id = $1`, [performedById])

  await logManualOverride({
    studentId: approval.studentId,
    departmentCode: approval.departmentCode,
    approvalId,
    originalResult,
    manualDecision: {
      status: newApprovalStatus,
      verificationStatus: manualVerificationStatus,
      decision: normalizedDecision,
    },
    justification: trimmedJustification,
    performedById,
  })

  const patternCheck = await checkOverridePatterns({
    performedById,
    departmentCode: approval.departmentCode,
    officerName: officerRes.rows[0]?.name,
  })

  emitVerificationStatusChanged({
    studentId: approval.studentId,
    requestId: approval.requestId,
    departmentCode: approval.departmentCode,
    approvalId,
    verificationStatus: manualVerificationStatus,
    approvalStatus: newApprovalStatus,
    autoApproved: false,
    needsManualReview: false,
    manualOverride: true,
  })

  return {
    approvalId,
    decision: normalizedDecision,
    approvalStatus: newApprovalStatus,
    verificationStatus: manualVerificationStatus,
    requestStatus,
    originalAutoVerification: originalResult,
    requiresAdministrativeReview: patternCheck.requiresAdministrativeReview,
    overrideMonitoring: patternCheck,
  }
}
