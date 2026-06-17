/**
 * Re-verification when central database records change (Requirements 5.5, Property 11).
 */

import pool from '../lib/db.js'
import { DEPT_CODE_TO_VERIFIER } from './autoVerification.utils.js'
import { verifyStudentViaPool } from './autoVerification.verify.pool.js'
import {
  applyVerificationResultViaPool,
  recomputeRequestStatusViaPool,
} from './autoVerification.pool.js'
import { logReVerification } from './verificationAudit.service.js'

/** Maps changed data tables to clearance department codes that should re-verify. */
export const DATA_SOURCE_TO_CLEARANCE_DEPARTMENTS = {
  library_records: ['LIBRARY'],
  financial_transactions: ['FINANCE', 'CAFETERIA'],
  dormitory_inspections: ['DORMITORY', 'DORM'],
  disciplinary_records: ['DISCIPLINE'],
  service_obligations: ['STUDENT_AFFAIRS', 'AFFAIRS'],
  project_equipment: ['DEPARTMENT_HEAD', 'DEPARTMENT'],
  Student: ['REGISTRAR'],
  Laptop: ['LAPTOP_SECURITY', 'LAPTOP'],
}

export async function reverifyDepartmentsForStudentViaPool(
  studentId,
  clearanceDeptCodes,
  { dataSource = null } = {}
) {
  if (!clearanceDeptCodes?.length) {
    return { skipped: true, reason: 'NO_DEPARTMENTS' }
  }

  const requestRes = await pool.query(
    `SELECT id, blocked, status
     FROM clearance_requests
     WHERE "studentId" = $1
       AND status IN ('PENDING', 'PARTIALLY_CLEARED')
     ORDER BY "requestedAt" DESC
     LIMIT 1`,
    [studentId]
  )

  if (!requestRes.rows.length) {
    return { skipped: true, reason: 'NO_ACTIVE_REQUEST' }
  }

  const request = requestRes.rows[0]
  if (request.blocked) {
    return { skipped: true, reason: 'REQUEST_BLOCKED', requestId: request.id }
  }

  const outcomes = []

  for (const deptCode of clearanceDeptCodes) {
    const approvalRes = await pool.query(
      `SELECT ca.id, ca.status, cd.code AS "departmentCode"
       FROM clearance_approvals ca
       JOIN clearance_departments cd ON cd.id = ca."departmentId"
       WHERE ca."requestId" = $1 AND cd.code = $2 AND ca.status = 'PENDING'`,
      [request.id, deptCode]
    )

    if (!approvalRes.rows.length) {
      outcomes.push({ departmentCode: deptCode, skipped: true, reason: 'NO_PENDING_APPROVAL' })
      continue
    }

    const approval = approvalRes.rows[0]
    const verifierCode = DEPT_CODE_TO_VERIFIER[deptCode] ?? deptCode

    const priorStatusRes = await pool.query(
      `SELECT "verificationStatus" FROM clearance_approvals WHERE id = $1`,
      [approval.id]
    )
    const oldStatus = priorStatusRes.rows[0]?.verificationStatus ?? 'PENDING'

    try {
      const result = await verifyStudentViaPool(studentId, verifierCode)
      const applied = await applyVerificationResultViaPool(approval.id, result)
      try {
        await logReVerification({
          studentId,
          departmentCode: deptCode,
          oldStatus,
          newStatus: result.verificationStatus,
          result,
          dataSource,
        })
      } catch {
        /* non-critical */
      }
      outcomes.push({ departmentCode: deptCode, result, applied })
    } catch (err) {
      outcomes.push({ departmentCode: deptCode, error: err.message })
    }
  }

  const newStatus = await recomputeRequestStatusViaPool(request.id)

  return { requestId: request.id, requestStatus: newStatus, outcomes }
}

export async function handleStudentDataChangeViaPool(studentId, dataSourceTable) {
  const clearanceDeptCodes = DATA_SOURCE_TO_CLEARANCE_DEPARTMENTS[dataSourceTable] ?? []
  return reverifyDepartmentsForStudentViaPool(studentId, clearanceDeptCodes, {
    dataSource: dataSourceTable,
  })
}
