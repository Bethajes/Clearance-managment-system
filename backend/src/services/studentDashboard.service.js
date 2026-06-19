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
  // Exception-Based Model: Status is determined by active holds
  const [holdsRes, departmentsRes, studentRes, historyRes] = await Promise.all([
    pool.query(
      `SELECT h.*, cd.name AS "departmentName", cd.code AS "departmentCode", u.name AS "officerName"
       FROM clearance_holds h
       JOIN clearance_departments cd ON cd.id = h."departmentId"
       JOIN "User" u ON u.id = h."placedById"
       WHERE h."studentId" = $1 AND h."isActive" = true
       ORDER BY h."createdAt" DESC`,
      [studentId]
    ),
    pool.query(
      `SELECT id, code, name, "orderIndex"
       FROM clearance_departments
       WHERE "isActive" = true
       ORDER BY "orderIndex" ASC`
    ),
    pool.query(
      `SELECT id, name, photo, department FROM "Student" WHERE id = $1`,
      [studentId]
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

  const activeHolds = holdsRes.rows
  const departments = departmentsRes.rows
  const student = studentRes.rows[0]

  if (!student) return null

  // Map holds to departments
  const holdsByDeptCode = {}
  activeHolds.forEach(h => {
    if (!holdsByDeptCode[h.departmentCode]) holdsByDeptCode[h.departmentCode] = []
    holdsByDeptCode[h.departmentCode].push(h)
  })

  // Build the department-wise status (Default: APPROVED)
  const departmentStatus = departments.map(dept => {
    const deptHolds = holdsByDeptCode[dept.code] || []
    const hasHold = deptHolds.length > 0
    const pendingApproval = deptHolds.some((h) => h.resolutionStatus === 'PENDING_APPROVAL')

    let status = 'APPROVED'
    if (pendingApproval) status = 'RESOLVED_WAITING'
    else if (hasHold) status = 'HOLD'

    return {
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      orderIndex: dept.orderIndex,
      status,
      holds: deptHolds,
      comment: hasHold ? deptHolds[0].reason : null,
      actedAt: hasHold ? deptHolds[0].createdAt : null,
    }
  })

  const isFullyCleared = activeHolds.length === 0
  const hasPendingApproval = activeHolds.some((h) => h.resolutionStatus === 'PENDING_APPROVAL')
  
  // Calculate progress percentage (not really applicable in exception model, but kept for UI)
  const clearedCount = departments.length - Object.keys(holdsByDeptCode).length
  const progressPercentage = Math.floor((clearedCount / departments.length) * 100)

  return {
    request: {
      studentId,
      studentName: student.name,
      photo: student.photo,
      department: student.department,
      status: isFullyCleared ? 'FULLY_CLEARED' : 'CLEARANCE_HOLDS_DETECTED',
      message: isFullyCleared
        ? 'Student has no pending obligations.'
        : hasPendingApproval
          ? 'Hold resolved — waiting department confirmation.'
          : 'Student has unresolved obligations and cannot receive final clearance.',
      isFullyCleared,
      hasPendingApproval,
      activeHoldsCount: activeHolds.length,
      clearedCount,
      totalCount: departments.length,
      progressPercentage,
      academicYear: '2025/2026', // Fallback
      semester: '2',
      requestType: 'GRADUATION',
      approvals: departmentStatus, // Reuse this for the UI
    },
    departments: departmentStatus,
    activeHolds,
    history: historyRes.rows,
  }
}
