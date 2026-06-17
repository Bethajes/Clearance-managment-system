/**
 * Pool-based auto-verification apply logic (for property tests without Prisma adapter).
 */

import crypto from 'crypto'
import pool from '../lib/db.js'
import {
  SYSTEM_USER_EMAIL,
  DEPT_CODE_TO_VERIFIER,
  buildApprovalUpdateData,
} from './autoVerification.utils.js'
import { emitVerificationStatusChanged } from '../lib/websocket.js'
import {
  logVerificationApplied,
  logVerificationError,
} from './verificationAudit.service.js'
import {
  notifyDepartmentOfficersManualReview,
  notifyStudentClearanceUpdate,
  checkPerformanceThreshold,
} from './verificationNotification.service.js'

let cachedSystemUserId = null

export async function getSystemUserIdViaPool() {
  if (cachedSystemUserId) return cachedSystemUserId

  const existing = await pool.query(`SELECT id FROM "User" WHERE email = $1 LIMIT 1`, [
    SYSTEM_USER_EMAIL,
  ])
  if (existing.rows.length) {
    cachedSystemUserId = existing.rows[0].id
    return cachedSystemUserId
  }

  const id = crypto.randomUUID()
  await pool.query(
    `INSERT INTO "User" (id, name, username, email, password, role, "isVerified", "studentId")
     VALUES ($1, 'Auto-Verification System', 'system', $2, 'disabled', 'ADMIN'::"Role", true, NULL)`,
    [id, SYSTEM_USER_EMAIL]
  )
  cachedSystemUserId = id
  return id
}

/**
 * Apply a verification result to a clearance approval row.
 */
export async function applyVerificationResultViaPool(approvalId, result) {
  const approvalRes = await pool.query(
    `SELECT ca.id, ca.status, ca."requestId", cr.blocked, cr."studentId", cd.code AS "departmentCode"
     FROM clearance_approvals ca
     JOIN clearance_requests cr ON cr.id = ca."requestId"
     JOIN clearance_departments cd ON cd.id = ca."departmentId"
     WHERE ca.id = $1`,
    [approvalId]
  )
  if (!approvalRes.rows.length) {
    throw new Error(`Clearance approval not found: ${approvalId}`)
  }

  const approval = approvalRes.rows[0]
  if (approval.status !== 'PENDING') {
    return { skipped: true, reason: 'ALREADY_ACTED', approvalId }
  }

  const priorVerificationStatus = await pool.query(
    `SELECT "verificationStatus" FROM clearance_approvals WHERE id = $1`,
    [approvalId]
  )
  const oldVerificationStatus = priorVerificationStatus.rows[0]?.verificationStatus ?? 'PENDING'

  const systemUserId = await getSystemUserIdViaPool()
  const update = buildApprovalUpdateData(result, systemUserId)

  await pool.query(
    `UPDATE clearance_approvals
     SET status = COALESCE($1, status),
         "approverId" = $2,
         "actedAt" = $3,
         comment = $4,
         "issueType" = $5,
         "issueDescription" = $6,
         "autoApproved" = $7,
         "verificationStatus" = $8::"AutoVerificationStatus",
         "verificationResult" = $9::jsonb,
         "verificationFailureReasons" = $10::jsonb,
         "reviewReasons" = $11::jsonb,
         "verifiedAt" = $12,
         "needsManualReview" = $13
     WHERE id = $14`,
    [
      update.status ?? null,
      update.approverId ?? null,
      update.actedAt ?? null,
      update.comment ?? null,
      update.issueType ?? null,
      update.issueDescription ?? null,
      update.autoApproved,
      update.verificationStatus,
      JSON.stringify(update.verificationResult),
      JSON.stringify(update.verificationFailureReasons),
      JSON.stringify(update.reviewReasons),
      update.verifiedAt,
      update.needsManualReview,
      approvalId,
    ]
  )

  if (update.status === 'APPROVED') {
    await recomputeRequestStatusViaPool(approval.requestId)
  }

  emitVerificationStatusChanged({
    studentId: approval.studentId,
    requestId: approval.requestId,
    departmentCode: approval.departmentCode,
    approvalId,
    verificationStatus: update.verificationStatus,
    approvalStatus: update.status,
    autoApproved: update.autoApproved,
    needsManualReview: update.needsManualReview,
  })

  try {
    if (update.needsManualReview) {
      const reasons = Array.isArray(result.reviewReasons)
        ? result.reviewReasons
        : update.reviewReasons
          ? typeof update.reviewReasons === 'string'
            ? JSON.parse(update.reviewReasons)
            : update.reviewReasons
          : []
      await notifyDepartmentOfficersManualReview({
        departmentCode: approval.departmentCode,
        studentId: approval.studentId,
        requestId: approval.requestId,
        approvalId,
        reasons,
      })
    }

    await notifyStudentClearanceUpdate({
      studentId: approval.studentId,
      requestId: approval.requestId,
      departmentCode: approval.departmentCode,
      verificationStatus: update.verificationStatus,
      approvalStatus: update.status,
    })
  } catch (notifyErr) {
    console.warn('Failed to send verification notifications:', notifyErr.message)
  }

  try {
    await logVerificationApplied({
      studentId: approval.studentId,
      departmentCode: result.departmentCode ?? approval.departmentCode,
      approvalId,
      oldStatus: oldVerificationStatus,
      newStatus: update.verificationStatus,
      result,
      performedById: systemUserId,
    })
  } catch (auditErr) {
    console.warn('Failed to write verification audit log:', auditErr.message)
  }

  return { skipped: false, approvalId, update }
}

/**
 * Verify one department and persist the outcome on its approval.
 */
export async function verifyAndApplyViaPool(approvalId, studentId, departmentCode) {
  const { AutoVerificationService } = await import('./autoVerification.service.js')
  const service = new AutoVerificationService()
  const verifierCode = DEPT_CODE_TO_VERIFIER[departmentCode]
  if (!verifierCode) {
    throw new Error(`No verifier mapped for department: ${departmentCode}`)
  }

  const started = Date.now()
  const result = await service.verifyStudent(studentId, verifierCode, { useCache: false })
  const applied = await applyVerificationResultViaPool(approvalId, result)
  const durationMs = Date.now() - started
  try {
    await checkPerformanceThreshold({
      operation: `verify:${departmentCode}`,
      durationMs,
    })
  } catch {
    /* non-critical */
  }
  return { result, applied }
}

/**
 * Run auto-verification for all pending approvals on a request.
 */
export async function processRequestVerificationViaPool(requestId) {
  const requestRes = await pool.query(
    `SELECT id, "studentId", blocked FROM clearance_requests WHERE id = $1`,
    [requestId]
  )
  if (!requestRes.rows.length) {
    throw new Error(`Clearance request not found: ${requestId}`)
  }

  const request = requestRes.rows[0]
  if (request.blocked) {
    return { skipped: true, reason: 'REQUEST_BLOCKED', requestId }
  }

  const approvalsRes = await pool.query(
    `SELECT ca.id, ca.status, cd.code AS "departmentCode"
     FROM clearance_approvals ca
     JOIN clearance_departments cd ON cd.id = ca."departmentId"
     WHERE ca."requestId" = $1 AND ca.status = 'PENDING'`,
    [requestId]
  )

  const outcomes = []
  const { AutoVerificationService } = await import('./autoVerification.service.js')
  const service = new AutoVerificationService()

  for (const approval of approvalsRes.rows) {
    const verifierCode = DEPT_CODE_TO_VERIFIER[approval.departmentCode]
    if (!verifierCode) {
      outcomes.push({ approvalId: approval.id, skipped: true, reason: 'NO_VERIFIER' })
      continue
    }

    try {
      const result = await service.verifyStudent(request.studentId, verifierCode, {
        useCache: false,
      })
      const applied = await applyVerificationResultViaPool(approval.id, result)
      outcomes.push({ approvalId: approval.id, result, applied })
    } catch (error) {
      outcomes.push({ approvalId: approval.id, error: error.message })
      try {
        await logVerificationError({
          studentId: request.studentId,
          departmentCode: approval.departmentCode,
          error,
          context: { approvalId: approval.id, requestId },
        })
      } catch {
        /* non-critical */
      }
    }
  }

  return { requestId, outcomes }
}

export async function recomputeRequestStatusViaPool(requestId) {
  const approvalsRes = await pool.query(
    `SELECT status FROM clearance_approvals WHERE "requestId" = $1`,
    [requestId]
  )
  const statuses = approvalsRes.rows.map((r) => r.status)
  const anyRejected = statuses.includes('REJECTED')
  const allResolved = statuses.every((s) => s === 'APPROVED' || s === 'SKIPPED')
  const anyApproved = statuses.some((s) => s === 'APPROVED' || s === 'SKIPPED')

  let newStatus = 'PENDING'
  if (anyRejected) newStatus = 'REJECTED'
  else if (allResolved) newStatus = 'CLEARED'
  else if (anyApproved) newStatus = 'PARTIALLY_CLEARED'

  await pool.query(`UPDATE clearance_requests SET status = $1 WHERE id = $2`, [
    newStatus,
    requestId,
  ])
  return newStatus
}
