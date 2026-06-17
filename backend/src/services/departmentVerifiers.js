/**
 * Department Verification Engines
 *
 * Each class implements a `verify(studentId)` method that queries the central
 * database and returns a structured VerificationResult.
 *
 * VerificationResult shape:
 * {
 *   studentId: string,
 *   departmentCode: string,
 *   verificationStatus: 'AUTO_APPROVED' | 'NEEDS_REVIEW' | 'REJECTED' | 'BLOCKED',
 *   verifiedAt: Date,
 *   verificationCriteria: Array<{ criterion, status, details, dataSource }>,
 *   autoApproved: boolean,
 *   needsManualReview: boolean,
 *   reviewReasons: string[],
 *   blockingIssues: string[]
 * }
 */

import pool from '../lib/db.js'
import prisma from '../lib/prisma.js'
import { laptopClearanceIntegrationService } from './laptopClearanceIntegration.service.js'

// ---------------------------------------------------------------------------
// RegistrarVerifier
// ---------------------------------------------------------------------------

export class RegistrarVerifier {
  async verify(studentId) {
    const criteria = []
    const reviewReasons = []

    // Check student activation / registration status
    const studentResult = await pool.query(
      `SELECT id, "isActivated", department FROM "Student" WHERE id = $1`,
      [studentId]
    )

    if (studentResult.rows.length === 0) {
      throw new Error(`Student not found: ${studentId}`)
    }

    const student = studentResult.rows[0]
    const isActivated = student.isActivated

    criteria.push({
      criterion: 'registration_status',
      status: isActivated ? 'PASS' : 'FAIL',
      details: isActivated ? 'Student is registered and activated' : 'Student account is not activated',
      dataSource: 'Student.isActivated'
    })

    if (!isActivated) {
      reviewReasons.push('Student account is not activated in the central database')
    }

    const autoApproved = reviewReasons.length === 0
    return _buildResult(studentId, 'REGISTRAR', criteria, reviewReasons, autoApproved)
  }
}

// ---------------------------------------------------------------------------
// LibraryVerifier
// ---------------------------------------------------------------------------

export class LibraryVerifier {
  async verify(studentId) {
    const criteria = []
    const reviewReasons = []

    // 1. Check for overdue or lost books
    const overdueResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM library_records
       WHERE "studentId" = $1
         AND status IN ('OVERDUE', 'LOST')`,
      [studentId]
    )
    const overdueCount = parseInt(overdueResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'overdue_books',
      status: overdueCount === 0 ? 'PASS' : 'FAIL',
      details: overdueCount === 0
        ? 'No overdue or lost books'
        : `${overdueCount} overdue/lost book(s) on record`,
      dataSource: 'library_records.status'
    })

    if (overdueCount > 0) {
      reviewReasons.push(`OVERDUE_BOOKS: ${overdueCount} item(s) not returned`)
    }

    // 2. Check for outstanding fines (unreturned items with a fine amount)
    const finesResult = await pool.query(
      `SELECT COALESCE(SUM("fineAmount"), 0) AS total
       FROM library_records
       WHERE "studentId" = $1
         AND "returnDate" IS NULL
         AND "fineAmount" IS NOT NULL
         AND "fineAmount" > 0`,
      [studentId]
    )
    const outstandingFines = parseFloat(finesResult.rows[0].total)

    criteria.push({
      criterion: 'outstanding_fines',
      status: outstandingFines === 0 ? 'PASS' : 'FAIL',
      details: outstandingFines === 0
        ? 'No outstanding library fines'
        : `Outstanding fines: ${outstandingFines.toFixed(2)} ETB`,
      dataSource: 'library_records.fineAmount'
    })

    if (outstandingFines > 0) {
      reviewReasons.push(`OUTSTANDING_FINE: ${outstandingFines.toFixed(2)} ETB`)
    }

    // 3. Check for active (unreturned) borrowed items
    const activeResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM library_records
       WHERE "studentId" = $1
         AND status = 'ACTIVE'
         AND "returnDate" IS NULL`,
      [studentId]
    )
    const activeCount = parseInt(activeResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'unreturned_items',
      status: activeCount === 0 ? 'PASS' : 'WARNING',
      details: activeCount === 0
        ? 'All borrowed items returned'
        : `${activeCount} item(s) currently borrowed`,
      dataSource: 'library_records.status'
    })

    // Active borrows are a warning but not a hard block — flag for review
    if (activeCount > 0) {
      reviewReasons.push(`ACTIVE_BORROWS: ${activeCount} item(s) still checked out`)
    }

    const autoApproved = reviewReasons.length === 0
    return _buildResult(studentId, 'LIBRARY', criteria, reviewReasons, autoApproved)
  }
}

// ---------------------------------------------------------------------------
// FinanceVerifier
// ---------------------------------------------------------------------------

export class FinanceVerifier {
  async verify(studentId) {
    const criteria = []
    const reviewReasons = []

    const pendingResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM financial_transactions
       WHERE "studentId" = $1
         AND status IN ('PENDING', 'OVERDUE')`,
      [studentId]
    )
    const pendingCount = parseInt(pendingResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'payment_status',
      status: pendingCount === 0 ? 'PASS' : 'FAIL',
      details: pendingCount === 0
        ? 'No pending or overdue financial obligations'
        : `${pendingCount} unpaid transaction(s) on record`,
      dataSource: 'financial_transactions.status'
    })

    if (pendingCount > 0) {
      reviewReasons.push(`OUTSTANDING_PAYMENTS: ${pendingCount} unpaid transaction(s)`)
    }

    const amountResult = await pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS total
       FROM financial_transactions
       WHERE "studentId" = $1
         AND status IN ('PENDING', 'OVERDUE')`,
      [studentId]
    )
    const amountDue = parseFloat(amountResult.rows[0].total)

    criteria.push({
      criterion: 'amount_due',
      status: amountDue === 0 ? 'PASS' : 'FAIL',
      details: amountDue === 0
        ? 'No outstanding balance'
        : `Outstanding balance: ${amountDue.toFixed(2)} ETB`,
      dataSource: 'financial_transactions.amount'
    })

    if (amountDue > 0) {
      reviewReasons.push(`AMOUNT_DUE: ${amountDue.toFixed(2)} ETB`)
    }

    const overdueResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM financial_transactions
       WHERE "studentId" = $1
         AND status = 'OVERDUE'`,
      [studentId]
    )
    const overdueCount = parseInt(overdueResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'overdue_payments',
      status: overdueCount === 0 ? 'PASS' : 'FAIL',
      details: overdueCount === 0
        ? 'No overdue payments'
        : `${overdueCount} overdue payment(s)`,
      dataSource: 'financial_transactions.status'
    })

    if (overdueCount > 0) {
      reviewReasons.push(`OVERDUE_PAYMENTS: ${overdueCount} transaction(s) past due`)
    }

    const autoApproved = reviewReasons.length === 0
    return _buildResult(studentId, 'FINANCE', criteria, reviewReasons, autoApproved)
  }
}

// ---------------------------------------------------------------------------
// DormitoryVerifier
// ---------------------------------------------------------------------------

export class DormitoryVerifier {
  async verify(studentId) {
    const criteria = []
    const reviewReasons = []

    const failedResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM dormitory_inspections
       WHERE "studentId" = $1
         AND status = 'FAILED'
         AND "resolvedDate" IS NULL`,
      [studentId]
    )
    const failedCount = parseInt(failedResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'inspection_status',
      status: failedCount === 0 ? 'PASS' : 'FAIL',
      details: failedCount === 0
        ? 'No unresolved failed dormitory inspections'
        : `${failedCount} failed inspection(s) without resolution`,
      dataSource: 'dormitory_inspections.status'
    })

    if (failedCount > 0) {
      reviewReasons.push(`UNRESOLVED_INSPECTION: ${failedCount} failed inspection(s)`)
    }

    const pendingResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM dormitory_inspections
       WHERE "studentId" = $1
         AND status = 'PENDING'`,
      [studentId]
    )
    const pendingCount = parseInt(pendingResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'pending_inspections',
      status: pendingCount === 0 ? 'PASS' : 'WARNING',
      details: pendingCount === 0
        ? 'No pending dormitory inspections'
        : `${pendingCount} inspection(s) still pending`,
      dataSource: 'dormitory_inspections.status'
    })

    if (pendingCount > 0) {
      reviewReasons.push(`PENDING_INSPECTION: ${pendingCount} inspection(s) awaiting completion`)
    }

    const autoApproved = reviewReasons.length === 0
    return _buildResult(studentId, 'DORM', criteria, reviewReasons, autoApproved)
  }
}

// ---------------------------------------------------------------------------
// DisciplineVerifier
// ---------------------------------------------------------------------------

export class DisciplineVerifier {
  async verify(studentId) {
    const criteria = []
    const reviewReasons = []

    const unresolvedResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM disciplinary_records
       WHERE "studentId" = $1
         AND "resolvedDate" IS NULL`,
      [studentId]
    )
    const unresolvedCount = parseInt(unresolvedResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'conduct_records',
      status: unresolvedCount === 0 ? 'PASS' : 'FAIL',
      details: unresolvedCount === 0
        ? 'No unresolved disciplinary records'
        : `${unresolvedCount} unresolved disciplinary record(s)`,
      dataSource: 'disciplinary_records.resolvedDate'
    })

    if (unresolvedCount > 0) {
      reviewReasons.push(`UNRESOLVED_DISCIPLINE: ${unresolvedCount} record(s) open`)
    }

    const criticalResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM disciplinary_records
       WHERE "studentId" = $1
         AND severity = 'CRITICAL'
         AND "resolvedDate" IS NULL`,
      [studentId]
    )
    const criticalCount = parseInt(criticalResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'critical_incidents',
      status: criticalCount === 0 ? 'PASS' : 'FAIL',
      details: criticalCount === 0
        ? 'No unresolved critical incidents'
        : `${criticalCount} unresolved critical incident(s)`,
      dataSource: 'disciplinary_records.severity'
    })

    if (criticalCount > 0) {
      reviewReasons.push(`CRITICAL_INCIDENT: ${criticalCount} unresolved critical record(s)`)
    }

    const autoApproved = reviewReasons.length === 0
    return _buildResult(studentId, 'DISCIPLINE', criteria, reviewReasons, autoApproved)
  }
}

// ---------------------------------------------------------------------------
// StudentAffairsVerifier
// ---------------------------------------------------------------------------

export class StudentAffairsVerifier {
  async verify(studentId) {
    const criteria = []
    const reviewReasons = []

    const incompleteResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM service_obligations
       WHERE "studentId" = $1
         AND status IN ('PENDING', 'OVERDUE')`,
      [studentId]
    )
    const incompleteCount = parseInt(incompleteResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'service_obligations',
      status: incompleteCount === 0 ? 'PASS' : 'FAIL',
      details: incompleteCount === 0
        ? 'No pending or overdue service obligations'
        : `${incompleteCount} incomplete service obligation(s)`,
      dataSource: 'service_obligations.status'
    })

    if (incompleteCount > 0) {
      reviewReasons.push(`INCOMPLETE_SERVICE: ${incompleteCount} obligation(s) pending or overdue`)
    }

    const hoursResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM service_obligations
       WHERE "studentId" = $1
         AND status = 'IN_PROGRESS'
         AND COALESCE("hoursCompleted", 0) < COALESCE("hoursRequired", 0)`,
      [studentId]
    )
    const insufficientHoursCount = parseInt(hoursResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'service_hours',
      status: insufficientHoursCount === 0 ? 'PASS' : 'FAIL',
      details: insufficientHoursCount === 0
        ? 'All in-progress obligations meet required hours'
        : `${insufficientHoursCount} obligation(s) below required hours`,
      dataSource: 'service_obligations.hoursCompleted'
    })

    if (insufficientHoursCount > 0) {
      reviewReasons.push(`INSUFFICIENT_HOURS: ${insufficientHoursCount} obligation(s) below required hours`)
    }

    const autoApproved = reviewReasons.length === 0
    return _buildResult(studentId, 'AFFAIRS', criteria, reviewReasons, autoApproved)
  }
}

// ---------------------------------------------------------------------------
// DepartmentHeadVerifier
// ---------------------------------------------------------------------------

export class DepartmentHeadVerifier {
  async verify(studentId) {
    const criteria = []
    const reviewReasons = []

    const equipmentResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM project_equipment
       WHERE "studentId" = $1
         AND status IN ('CHECKED_OUT', 'OVERDUE', 'DAMAGED')`,
      [studentId]
    )
    const outstandingCount = parseInt(equipmentResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'equipment_returns',
      status: outstandingCount === 0 ? 'PASS' : 'FAIL',
      details: outstandingCount === 0
        ? 'All project equipment returned in good standing'
        : `${outstandingCount} item(s) checked out, overdue, or damaged`,
      dataSource: 'project_equipment.status'
    })

    if (outstandingCount > 0) {
      reviewReasons.push(`EQUIPMENT_OUTSTANDING: ${outstandingCount} item(s) not cleared`)
    }

    const damagedResult = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM project_equipment
       WHERE "studentId" = $1
         AND status = 'DAMAGED'`,
      [studentId]
    )
    const damagedCount = parseInt(damagedResult.rows[0].cnt, 10)

    criteria.push({
      criterion: 'equipment_condition',
      status: damagedCount === 0 ? 'PASS' : 'FAIL',
      details: damagedCount === 0
        ? 'No damaged equipment on record'
        : `${damagedCount} damaged equipment record(s)`,
      dataSource: 'project_equipment.conditionOnReturn'
    })

    if (damagedCount > 0) {
      reviewReasons.push(`DAMAGED_EQUIPMENT: ${damagedCount} damaged item(s)`)
    }

    const autoApproved = reviewReasons.length === 0
    return _buildResult(studentId, 'DEPARTMENT', criteria, reviewReasons, autoApproved)
  }
}

// ---------------------------------------------------------------------------
// LaptopSecurityVerifier
// ---------------------------------------------------------------------------

export class LaptopSecurityVerifier {
  async verify(studentId) {
    const user = await prisma.user.findFirst({
      where: { studentId },
      select: { id: true },
    })

    if (!user) {
      throw new Error(`No user linked to student: ${studentId}`)
    }

    const status = await laptopClearanceIntegrationService.getLaptopSecurityStatus(user.id)

    if (!status.canProceed) {
      const laptop = status.blockingLaptops[0]
      return _buildResult(
        studentId,
        'LAPTOP',
        [
          {
            criterion: 'laptop_security_status',
            status: 'FAIL',
            details: `Laptop ${laptop.serialNumber} is ${laptop.securityStatus}`,
            dataSource: 'Laptop.securityStatus',
          },
        ],
        [],
        false,
        {
          blocked: true,
          blockingIssues: [`Laptop security status: ${laptop.securityStatus}`],
        }
      )
    }

    const criteria = [
      {
        criterion: 'laptop_security_status',
        status: 'PASS',
        details: status.laptops.length === 0
          ? 'No registered laptops on record'
          : 'No lost or stolen laptops on record',
        dataSource: 'Laptop.securityStatus',
      },
    ]

    if (status.laptops.length > 0) {
      const unverified = status.laptops.filter(
        (l) => l.verificationStatus && l.verificationStatus !== 'VERIFIED'
      )
      criteria.push({
        criterion: 'laptop_registration',
        status: unverified.length === 0 ? 'PASS' : 'WARNING',
        details: unverified.length === 0
          ? `${status.laptops.length} laptop(s) registered and verified`
          : `${unverified.length} laptop(s) pending verification`,
        dataSource: 'Laptop.verificationStatus',
      })
    }

    return _buildResult(studentId, 'LAPTOP', criteria, [], true)
  }
}

// ---------------------------------------------------------------------------
// Shared helper
// ---------------------------------------------------------------------------

function _buildResult(studentId, departmentCode, criteria, reviewReasons, autoApproved, options = {}) {
  const { blocked = false, blockingIssues = [] } = options

  if (blocked) {
    return {
      studentId,
      departmentCode,
      verificationStatus: 'BLOCKED',
      verifiedAt: new Date(),
      verificationCriteria: criteria,
      autoApproved: false,
      needsManualReview: false,
      reviewReasons: [],
      blockingIssues,
    }
  }

  return {
    studentId,
    departmentCode,
    verificationStatus: autoApproved ? 'AUTO_APPROVED' : 'NEEDS_REVIEW',
    verifiedAt: new Date(),
    verificationCriteria: criteria,
    autoApproved,
    needsManualReview: !autoApproved,
    reviewReasons,
    blockingIssues: [],
  }
}
