/**
 * Pool-based student verification (no Prisma). Used by property tests and re-verification.
 */

import pool from '../lib/db.js'

export async function verifyStudentViaPool(studentId, departmentCode) {
  const studentResult = await pool.query(
    `SELECT id, name, department FROM "Student" WHERE id = $1`,
    [studentId]
  )

  if (studentResult.rows.length === 0) {
    throw new Error(`Student not found: ${studentId}`)
  }

  const laptopBlock = await pool.query(
    `SELECT l.id, l."serialNumber", l."securityStatus"
     FROM "Laptop" l
     JOIN "User" u ON l."ownerId" = u.id
     WHERE u."studentId" = $1
       AND l."securityStatus" IN ('LOST', 'STOLEN')
     LIMIT 1`,
    [studentId]
  )

  if (laptopBlock.rows.length > 0) {
    return {
      studentId,
      departmentCode,
      verificationStatus: 'BLOCKED',
      verifiedAt: new Date(),
      verificationCriteria: [],
      autoApproved: false,
      needsManualReview: false,
      reviewReasons: [],
      blockingIssues: [`Laptop security status: ${laptopBlock.rows[0].securityStatus}`],
    }
  }

  let verificationCriteria = []
  let reviewReasons = []

  switch (departmentCode) {
    case 'LIBRARY': {
      const overdue = await pool.query(
        `SELECT COUNT(*) AS cnt FROM library_records
         WHERE "studentId" = $1 AND status IN ('OVERDUE', 'LOST')`,
        [studentId]
      )
      const fines = await pool.query(
        `SELECT COALESCE(SUM("fineAmount"), 0) AS total FROM library_records
         WHERE "studentId" = $1 AND "returnDate" IS NULL`,
        [studentId]
      )
      verificationCriteria.push({ criterion: 'overdue_books', dataSource: 'library_records.status' })
      verificationCriteria.push({ criterion: 'outstanding_fines', dataSource: 'library_records.fine_amount' })
      if (parseInt(overdue.rows[0].cnt, 10) > 0 || parseFloat(fines.rows[0].total) > 0) {
        reviewReasons.push('Outstanding library obligations')
      }
      break
    }
    case 'FINANCE': {
      const pending = await pool.query(
        `SELECT COUNT(*) AS cnt FROM financial_transactions
         WHERE "studentId" = $1 AND status IN ('PENDING', 'OVERDUE')`,
        [studentId]
      )
      verificationCriteria.push({ criterion: 'payment_status', dataSource: 'financial_transactions.status' })
      if (parseInt(pending.rows[0].cnt, 10) > 0) {
        reviewReasons.push('Outstanding financial obligations')
      }
      break
    }
    case 'DORM': {
      const failed = await pool.query(
        `SELECT COUNT(*) AS cnt FROM dormitory_inspections
         WHERE "studentId" = $1 AND status = 'FAILED' AND "resolvedDate" IS NULL`,
        [studentId]
      )
      verificationCriteria.push({ criterion: 'inspection_status', dataSource: 'dormitory_inspections.status' })
      if (parseInt(failed.rows[0].cnt, 10) > 0) {
        reviewReasons.push('Unresolved dormitory inspection issues')
      }
      break
    }
    case 'DISCIPLINE': {
      const records = await pool.query(
        `SELECT COUNT(*) AS cnt FROM disciplinary_records
         WHERE "studentId" = $1 AND "resolvedDate" IS NULL`,
        [studentId]
      )
      verificationCriteria.push({ criterion: 'conduct_records', dataSource: 'disciplinary_records.severity' })
      if (parseInt(records.rows[0].cnt, 10) > 0) {
        reviewReasons.push('Unresolved disciplinary records')
      }
      break
    }
    case 'AFFAIRS': {
      const obligations = await pool.query(
        `SELECT COUNT(*) AS cnt FROM service_obligations
         WHERE "studentId" = $1 AND status IN ('PENDING', 'OVERDUE')`,
        [studentId]
      )
      verificationCriteria.push({ criterion: 'service_obligations', dataSource: 'service_obligations.status' })
      if (parseInt(obligations.rows[0].cnt, 10) > 0) {
        reviewReasons.push('Incomplete service obligations')
      }
      break
    }
    case 'DEPARTMENT': {
      const equipment = await pool.query(
        `SELECT COUNT(*) AS cnt FROM project_equipment
         WHERE "studentId" = $1 AND status IN ('CHECKED_OUT', 'OVERDUE', 'DAMAGED')`,
        [studentId]
      )
      verificationCriteria.push({ criterion: 'equipment_returns', dataSource: 'project_equipment.status' })
      if (parseInt(equipment.rows[0].cnt, 10) > 0) {
        reviewReasons.push('Unreturned or damaged equipment')
      }
      break
    }
    case 'REGISTRAR': {
      const student = await pool.query(`SELECT "isActivated" FROM "Student" WHERE id = $1`, [studentId])
      verificationCriteria.push({
        criterion: 'registration_status',
        dataSource: 'Student.isActivated',
      })
      if (!student.rows[0]?.isActivated) {
        reviewReasons.push('Student account is not activated in the central database')
      }
      break
    }
    case 'LAPTOP':
    default: {
      verificationCriteria.push({ criterion: 'registration_status', dataSource: 'Student.isActivated' })
      break
    }
  }

  const autoApproved = reviewReasons.length === 0
  const verificationStatus = autoApproved ? 'AUTO_APPROVED' : 'NEEDS_REVIEW'

  return {
    studentId,
    departmentCode,
    verificationStatus,
    verifiedAt: new Date(),
    verificationCriteria,
    autoApproved,
    needsManualReview: !autoApproved,
    reviewReasons,
    blockingIssues: [],
  }
}
