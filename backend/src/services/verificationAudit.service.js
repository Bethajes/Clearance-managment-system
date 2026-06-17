/**
 * Verification audit logging (pool-based — no Prisma).
 * Requirements 7.1–7.5, Properties 12–13
 */

import crypto from 'crypto'
import pool from '../lib/db.js'

function toJsonb(value) {
  if (value === null || value === undefined) return null
  return JSON.stringify(value)
}

function parseJsonField(value) {
  if (value == null) return null
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

function rowToAuditLog(row) {
  if (!row) return null
  return {
    id: row.id,
    studentId: row.studentId,
    departmentCode: row.departmentCode,
    action: row.action,
    performedById: row.performedById,
    performedByName: row.performedByName ?? null,
    oldStatus: row.oldStatus,
    newStatus: row.newStatus,
    verificationData: parseJsonField(row.verificationData),
    justification: row.justification,
    createdAt: row.createdAt,
  }
}

/**
 * Create a verification audit log entry.
 */
export async function createVerificationAuditLog({
  studentId,
  departmentCode,
  action,
  performedById = null,
  oldStatus = null,
  newStatus = null,
  verificationData = null,
  justification = null,
}) {
  const id = crypto.randomUUID()

  const dataPayload =
    verificationData != null
      ? {
          ...verificationData,
          criteria: verificationData.criteria ?? verificationData.verificationCriteria,
          dataSources: extractDataSources(verificationData),
        }
      : null

  await pool.query(
    `INSERT INTO verification_audit_logs
       (id, "studentId", "departmentCode", action, "performedById",
        "oldStatus", "newStatus", "verificationData", justification)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
    [
      id,
      studentId,
      departmentCode,
      action,
      performedById,
      oldStatus,
      newStatus,
      toJsonb(dataPayload),
      justification,
    ]
  )

  return rowToAuditLog({
    id,
    studentId,
    departmentCode,
    action,
    performedById,
    oldStatus,
    newStatus,
    verificationData: dataPayload,
    justification,
    createdAt: new Date(),
  })
}

function extractDataSources(verificationData) {
  const criteria =
    verificationData?.verificationCriteria ??
    verificationData?.criteria ??
    verificationData?.result?.verificationCriteria ??
    []
  if (!Array.isArray(criteria)) return []
  return [...new Set(criteria.map((c) => c.dataSource).filter(Boolean))]
}

/**
 * Log auto-verification run (before apply).
 */
export async function logAutoVerification(studentId, departmentCode, result, performedById = null) {
  return createVerificationAuditLog({
    studentId,
    departmentCode,
    action: 'AUTO_VERIFICATION',
    performedById,
    newStatus: result.verificationStatus,
    verificationData: {
      criteria: result.verificationCriteria,
      result,
      autoApproved: result.autoApproved,
      needsManualReview: result.needsManualReview,
      reviewReasons: result.reviewReasons,
      blockingIssues: result.blockingIssues,
    },
  })
}

/**
 * Log outcome applied to a clearance approval.
 */
export async function logVerificationApplied({
  studentId,
  departmentCode,
  approvalId,
  oldStatus,
  newStatus,
  result,
  performedById = null,
}) {
  const action =
    newStatus === 'AUTO_APPROVED' || result?.autoApproved
      ? 'AUTO_APPROVED'
      : newStatus === 'BLOCKED'
        ? 'VERIFICATION_BLOCKED'
        : 'MANUAL_REVIEW_FLAGGED'

  return createVerificationAuditLog({
    studentId,
    departmentCode,
    action,
    performedById,
    oldStatus,
    newStatus: result?.verificationStatus ?? newStatus,
    verificationData: {
      approvalId,
      criteria: result?.verificationCriteria,
      result,
    },
  })
}

/**
 * Log re-verification after data change.
 */
export async function logReVerification({
  studentId,
  departmentCode,
  oldStatus,
  newStatus,
  result,
  dataSource,
  performedById = null,
}) {
  return createVerificationAuditLog({
    studentId,
    departmentCode,
    action: 'RE_VERIFICATION',
    performedById,
    oldStatus,
    newStatus: result?.verificationStatus ?? newStatus,
    verificationData: {
      dataSource,
      criteria: result?.verificationCriteria,
      result,
    },
  })
}

/**
 * Log verification or system errors.
 */
export async function logVerificationError({
  studentId,
  departmentCode,
  error,
  context = {},
  performedById = null,
}) {
  return createVerificationAuditLog({
    studentId,
    departmentCode,
    action: 'VERIFICATION_ERROR',
    performedById,
    verificationData: {
      error: error?.message ?? String(error),
      ...context,
    },
  })
}

/**
 * Log manual override (for section 12 integration).
 */
export async function logManualOverride({
  studentId,
  departmentCode,
  approvalId,
  originalResult,
  manualDecision,
  justification,
  performedById,
}) {
  return createVerificationAuditLog({
    studentId,
    departmentCode,
    action: 'MANUAL_OVERRIDE',
    performedById,
    oldStatus: originalResult?.verificationStatus,
    newStatus: manualDecision?.verificationStatus ?? manualDecision?.status,
    justification,
    verificationData: {
      approvalId,
      originalAutoVerification: originalResult,
      manualDecision,
    },
  })
}

/**
 * Query audit logs with filters and role-based access (Req 7.5, 10.3).
 */
export async function queryVerificationAuditLogs({
  filters = {},
  user,
  page = 1,
  pageSize = 50,
}) {
  const conditions = []
  const params = []
  let idx = 1

  const access = await buildAccessFilter(user, params, idx)
  if (access.denied) {
    return { data: [], pagination: { total: 0, page, pageSize, totalPages: 0 } }
  }
  if (access.clause) {
    conditions.push(access.clause)
    idx = access.nextIdx
  }

  if (filters.studentId) {
    conditions.push(`val."studentId" = $${idx++}`)
    params.push(filters.studentId)
  }

  if (filters.departmentCode) {
    conditions.push(`val."departmentCode" = $${idx++}`)
    params.push(filters.departmentCode)
  }

  if (filters.action) {
    conditions.push(`val.action = $${idx++}`)
    params.push(filters.action)
  }

  if (filters.dateFrom) {
    conditions.push(`val."createdAt" >= $${idx++}`)
    params.push(new Date(filters.dateFrom))
  }

  if (filters.dateTo) {
    conditions.push(`val."createdAt" <= $${idx++}`)
    params.push(new Date(filters.dateTo))
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const offset = (page - 1) * pageSize

  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS total FROM verification_audit_logs val ${whereClause}`,
    params
  )
  const total = countRes.rows[0].total
  const totalPages = Math.ceil(total / pageSize) || 0

  const dataRes = await pool.query(
    `SELECT val.*, u.name AS "performedByName"
     FROM verification_audit_logs val
     LEFT JOIN "User" u ON u.id = val."performedById"
     ${whereClause}
     ORDER BY val."createdAt" DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...params, pageSize, offset]
  )

  return {
    data: dataRes.rows.map(rowToAuditLog),
    pagination: { total, page, pageSize, totalPages },
  }
}

async function buildAccessFilter(user, params, startIdx) {
  let idx = startIdx

  if (!user) {
    return { denied: true }
  }

  if (user.role === 'ADMIN') {
    return { clause: null, nextIdx: idx }
  }

  if (user.role === 'STUDENT') {
    const studentRes = await pool.query(`SELECT "studentId" FROM "User" WHERE id = $1`, [user.id])
    const studentId = studentRes.rows[0]?.studentId
    if (!studentId) {
      return { denied: true }
    }
    params.push(studentId)
    return { clause: `val."studentId" = $${idx++}`, nextIdx: idx }
  }

  const officerRoles = [
    'LIBRARY_OFFICER',
    'FINANCE_OFFICER',
    'DORM_OFFICER',
    'REGISTRAR_OFFICER',
    'DEPARTMENT_OFFICER',
    'LAPTOP_SECURITY_OFFICER',
  ]

  if (officerRoles.includes(user.role)) {
    const deptRes = await pool.query(
      `SELECT cd.code
       FROM department_assignments da
       JOIN clearance_departments cd ON cd.id = da."departmentId"
       WHERE da."userId" = $1`,
      [user.id]
    )
    const codes = deptRes.rows.map((r) => r.code)
    if (!codes.length) {
      return { denied: true }
    }
    params.push(codes)
    return {
      clause: `val."departmentCode" = ANY($${idx++})`,
      nextIdx: idx,
    }
  }

  return { denied: true }
}
