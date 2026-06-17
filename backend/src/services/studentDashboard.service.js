import pool from '../lib/db.js'

const APPROVAL_SELECT = `
  ca.id,
  ca."requestId",
  ca."departmentId",
  ca."approverId",
  ca.status,
  ca.comment,
  ca."actedAt",
  ca."autoApproved",
  ca."verificationStatus",
  ca."needsManualReview",
  ca."reviewReasons",
  ca."verificationFailureReasons",
  ca."verificationResult",
  ca."verifiedAt",
  cd.name AS department_name,
  cd.code AS department_code,
  u.name AS approver_name
`

function parseJsonField(value) {
  if (value == null) return null
  if (typeof value === 'object') return value
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}

export function enrichApprovalForDashboard(row) {
  const verificationFailureReasons = parseJsonField(row.verificationFailureReasons)
  const reviewReasons = parseJsonField(row.reviewReasons)
  const verificationResult = parseJsonField(row.verificationResult)

  return {
    ...row,
    verificationFailureReasons,
    reviewReasons,
    verificationResult,
    isAutoVerified: row.autoApproved === true,
    requiresManualReview: row.needsManualReview === true,
    autoApprovalTimestamp: row.autoApproved ? row.actedAt : null,
    criteriaMet: row.autoApproved ? verificationResult?.verificationCriteria ?? null : null,
  }
}

export function buildDepartmentDashboard(activeDepartments, approvals) {
  const approvalByDeptId = new Map(approvals.map((a) => [a.departmentId, a]))

  return activeDepartments.map((dept) => {
    const approval = approvalByDeptId.get(dept.id)
    if (!approval) {
      return {
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        orderIndex: dept.orderIndex,
        status: 'NOT_STARTED',
        verificationStatus: 'PENDING',
        needsManualReview: false,
        autoApproved: false,
      }
    }

    const enriched = enrichApprovalForDashboard(approval)
    return {
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      orderIndex: dept.orderIndex,
      approvalId: enriched.id,
      status: enriched.status,
      verificationStatus: enriched.verificationStatus,
      needsManualReview: enriched.needsManualReview,
      autoApproved: enriched.autoApproved,
      verifiedAt: enriched.verifiedAt,
      reviewReasons: enriched.reviewReasons,
      verificationFailureReasons: enriched.verificationFailureReasons,
      verificationResult: enriched.verificationResult,
      isAutoVerified: enriched.isAutoVerified,
      requiresManualReview: enriched.requiresManualReview,
      autoApprovalTimestamp: enriched.autoApprovalTimestamp,
      criteriaMet: enriched.criteriaMet,
      comment: enriched.comment,
      actedAt: enriched.actedAt,
      approverName: enriched.approver_name,
    }
  })
}

/**
 * Aggregate rejection and verification-failure reasons across departments (Req 5.2, 5.3).
 */
export function aggregateRejectionReasons(approvals) {
  const reasons = []

  for (const row of approvals) {
    const approval = enrichApprovalForDashboard(row)
    const deptCode = approval.department_code
    const deptName = approval.department_name

    if ((approval.status === 'REJECTED' || approval.status === 'HOLD') && approval.comment?.trim()) {
      reasons.push({
        type: approval.status === 'HOLD' ? 'DEPARTMENT_HOLD' : 'DEPARTMENT_REJECTION',
        departmentCode: deptCode,
        departmentName: deptName,
        reason: approval.comment.trim(),
        source: 'officer_comment',
      })
    }

    const failureReasons = [
      ...(Array.isArray(approval.verificationFailureReasons)
        ? approval.verificationFailureReasons
        : []),
      ...(Array.isArray(approval.reviewReasons) ? approval.reviewReasons : []),
    ]

    const seen = new Set()
    for (const reasonText of failureReasons) {
      const key = `${deptCode}:${reasonText}`
      if (seen.has(key)) continue
      seen.add(key)
      const dataSource =
        approval.verificationResult?.verificationCriteria?.[0]?.dataSource ?? 'central_database'
      reasons.push({
        type: 'VERIFICATION_FAILURE',
        departmentCode: deptCode,
        departmentName: deptName,
        reason: reasonText,
        source: dataSource,
      })
    }

    if (approval.verificationStatus === 'BLOCKED') {
      const blocking = approval.verificationResult?.blockingIssues ?? []
      for (const issue of blocking) {
        reasons.push({
          type: 'SECURITY_BLOCK',
          departmentCode: deptCode,
          departmentName: deptName,
          reason: issue,
          source: 'Laptop.securityStatus',
        })
      }
    }
  }

  const byDepartment = {}
  for (const item of reasons) {
    if (!byDepartment[item.departmentCode]) {
      byDepartment[item.departmentCode] = {
        departmentCode: item.departmentCode,
        departmentName: item.departmentName,
        reasons: [],
      }
    }
    byDepartment[item.departmentCode].reasons.push(item)
  }

  return {
    totalCount: reasons.length,
    reasons,
    byDepartment: Object.values(byDepartment),
  }
}

export async function buildStudentDashboard(studentId) {
  const requestRes = await pool.query(
    `SELECT
       cr.id,
       cr."studentId",
       cr."requestedById",
       cr."requestedAt",
       cr.status,
       cr.blocked,
       cr."blockedByLaptopId",
       cr."blockedReason",
       cr."academicYear",
       cr.semester,
       cr."requestType",
       COUNT(ca.id) FILTER (WHERE ca.status IN ('APPROVED', 'SKIPPED'))::int AS "clearedCount",
       COUNT(ca.id)::int AS "totalCount",
       ROUND(
         100.0 * COUNT(ca.id) FILTER (WHERE ca.status IN ('APPROVED', 'SKIPPED'))
         / NULLIF(COUNT(ca.id), 0)
       )::int AS "progressPercentage"
     FROM clearance_requests cr
     LEFT JOIN clearance_approvals ca ON ca."requestId" = cr.id
     WHERE cr."studentId" = $1
       AND cr.status IN ('PENDING', 'PARTIALLY_CLEARED', 'BLOCKED', 'REJECTED')
     GROUP BY cr.id
     ORDER BY cr."requestedAt" DESC
     LIMIT 1`,
    [studentId]
  )

  if (!requestRes.rows.length) {
    return null
  }

  const request = requestRes.rows[0]

  const [approvalsRes, departmentsRes, historyRes] = await Promise.all([
    pool.query(
      `SELECT ${APPROVAL_SELECT}
       FROM clearance_approvals ca
       JOIN clearance_departments cd ON cd.id = ca."departmentId"
       LEFT JOIN "User" u ON u.id = ca."approverId"
       WHERE ca."requestId" = $1
       ORDER BY cd."orderIndex" ASC`,
      [request.id]
    ),
    pool.query(
      `SELECT id, code, name, "orderIndex"
       FROM clearance_departments
       WHERE "isActive" = true
       ORDER BY "orderIndex" ASC`
    ),
    pool.query(
      `SELECT id, "studentId", "requestedAt", status, "academicYear", semester, "requestType"
       FROM clearance_requests
       WHERE "studentId" = $1 AND status = 'CLEARED'
       ORDER BY "requestedAt" DESC
       LIMIT 3`,
      [studentId]
    ),
  ])

  const enrichedApprovals = approvalsRes.rows.map(enrichApprovalForDashboard)
  const departments = buildDepartmentDashboard(departmentsRes.rows, approvalsRes.rows)
  const aggregatedRejections = aggregateRejectionReasons(approvalsRes.rows)

  return {
    request: {
      ...request,
      approvals: enrichedApprovals,
    },
    departments,
    aggregatedRejections,
    history: historyRes.rows,
  }
}
