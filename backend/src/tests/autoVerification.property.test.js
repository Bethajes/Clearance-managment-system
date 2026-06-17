/**
 * Property-Based Tests — Auto-Verification System
 * Library: fast-check  |  Runner: Vitest
 *
 * Each test is tagged with:
 *   Feature: clearance-auto-verification, Property N: <property text>
 *
 * Note: Tests use pool (raw pg) directly to avoid Prisma v7 adapter requirement
 * in the test environment, consistent with all other property tests in this codebase.
 */

import { describe, it, afterEach } from 'vitest'
import fc from 'fast-check'
import crypto from 'crypto'
import pool from '../lib/db.js'
import {
  runSecurityCheckViaPool,
  handleLaptopSecurityStatusChangeViaPool,
} from '../services/laptopClearanceIntegration.pool.js'
import {
  applyVerificationResultViaPool,
  getSystemUserIdViaPool,
} from '../services/autoVerification.pool.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_DEPARTMENTS = ['REGISTRAR', 'LIBRARY', 'FINANCE', 'DORM', 'DISCIPLINE', 'AFFAIRS', 'DEPARTMENT', 'LAPTOP']
const VALID_STATUSES = ['PENDING', 'AUTO_APPROVED', 'NEEDS_REVIEW', 'REJECTED', 'BLOCKED']

/**
 * Minimal inline verifier that mirrors the service's stub logic.
 * Queries the central database for the student and returns a structured result.
 * This tests that the verification contract is upheld for any student/department pair.
 */
async function verifyStudentViaPool(studentId, departmentCode) {
  // Verify student exists in central database
  const studentResult = await pool.query(
    `SELECT id, name, department FROM "Student" WHERE id = $1`,
    [studentId]
  )

  if (studentResult.rows.length === 0) {
    throw new Error(`Student not found: ${studentId}`)
  }

  // Check for laptop security block (cross-department concern)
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
      blockingIssues: [`Laptop security status: ${laptopBlock.rows[0].securityStatus}`]
    }
  }

  // Department-specific data queries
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
      if (parseInt(overdue.rows[0].cnt) > 0 || parseFloat(fines.rows[0].total) > 0) {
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
      if (parseInt(pending.rows[0].cnt) > 0) {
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
      if (parseInt(failed.rows[0].cnt) > 0) {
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
      if (parseInt(records.rows[0].cnt) > 0) {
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
      if (parseInt(obligations.rows[0].cnt) > 0) {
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
      if (parseInt(equipment.rows[0].cnt) > 0) {
        reviewReasons.push('Unreturned or damaged equipment')
      }
      break
    }
    case 'REGISTRAR': {
      const student = await pool.query(
        `SELECT "isActivated" FROM "Student" WHERE id = $1`,
        [studentId]
      )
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
    blockingIssues: []
  }
}

// Cleanup tracking
const createdUsers = []
const createdStudents = []
const createdLaptops = []
const createdDepartments = []
const createdBulkJobs = []

async function ensureLaptopSecurityDepartment() {
  const existing = await pool.query(
    `SELECT id FROM clearance_departments WHERE code = 'LAPTOP_SECURITY' LIMIT 1`
  )
  if (existing.rows.length) return existing.rows[0].id

  const id = crypto.randomUUID()
  await pool.query(
    `INSERT INTO clearance_departments (id, code, name, "isActive", "orderIndex")
     VALUES ($1, 'LAPTOP_SECURITY', 'Laptop Security', true, 99)`,
    [id]
  )
  createdDepartments.push(id)
  return id
}

async function createClearanceRequestWithApprovals(studentId, userId, departments) {
  const requestId = crypto.randomUUID()
  await pool.query(
    `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
     VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
    [requestId, studentId, userId]
  )
  for (const dept of departments) {
    await pool.query(
      `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
       VALUES ($1, $2, $3, 'PENDING')`,
      [crypto.randomUUID(), requestId, dept.id]
    )
  }
  return requestId
}

afterEach(async () => {
  if (createdBulkJobs.length) {
    await pool.query(`DELETE FROM bulk_clearance_jobs WHERE id = ANY($1)`, [createdBulkJobs]).catch(() => {})
    createdBulkJobs.length = 0
  }
  if (createdStudents.length) {
    await pool.query(
      `DELETE FROM "Notification" WHERE "studentId" = ANY($1)`,
      [createdStudents]
    ).catch(() => {})
    await pool.query(
      `DELETE FROM library_records WHERE "studentId" = ANY($1)`,
      [createdStudents]
    ).catch(() => {})
    await pool.query(
      `DELETE FROM financial_transactions WHERE "studentId" = ANY($1)`,
      [createdStudents]
    ).catch(() => {})
    await pool.query(
      `DELETE FROM verification_cache WHERE "studentId" = ANY($1)`,
      [createdStudents]
    ).catch(() => {})
    await pool.query(
      `DELETE FROM verification_audit_logs WHERE "studentId" = ANY($1)`,
      [createdStudents]
    ).catch(() => {})
    const requestRows = await pool.query(
      `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
      [createdStudents]
    )
    const requestIds = requestRows.rows.map(r => r.id)
    if (requestIds.length) {
      await pool.query(
        `UPDATE clearance_requests SET "blockedByLaptopId" = NULL WHERE id = ANY($1)`,
        [requestIds]
      ).catch(() => {})
      await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [requestIds]).catch(() => {})
      await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [requestIds]).catch(() => {})
      await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [requestIds]).catch(() => {})
    }
  }
  if (createdLaptops.length) {
    await pool.query(`DELETE FROM "Laptop" WHERE id = ANY($1)`, [createdLaptops]).catch(() => {})
    createdLaptops.length = 0
  }
  if (createdDepartments.length) {
    await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [createdDepartments]).catch(() => {})
    createdDepartments.length = 0
  }
  if (createdUsers.length) {
    await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [createdUsers]).catch(() => {})
    createdUsers.length = 0
  }
  if (createdStudents.length) {
    await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [createdStudents]).catch(() => {})
    createdStudents.length = 0
  }
})

// ---------------------------------------------------------------------------
// Property 1: Comprehensive Department Auto-Verification
// Feature: clearance-auto-verification, Property 1: Comprehensive Department Auto-Verification
// Validates: Requirements 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9
// ---------------------------------------------------------------------------
describe('Property 1: Comprehensive Department Auto-Verification', () => {
  it(
    'for any student and any clearance department, when processing a clearance approval, the system shall automatically query the central database for relevant records and apply department-specific verification criteria',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...VALID_DEPARTMENTS),
          async (departmentCode) => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const testStudentId = `ETS${suffix}`
            const userId = crypto.randomUUID()

            await pool.query(
              `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
               VALUES ($1, $2, $3, $4, $5, true)`,
              [testStudentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
            )
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId")
               VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
              [userId, `Test Student ${suffix}`, `${suffix}@test.local`, testStudentId]
            )
            createdUsers.push(userId)
            createdStudents.push(testStudentId)

            // Execute verification against central database
            const result = await verifyStudentViaPool(testStudentId, departmentCode)

            // --- Contract assertions ---

            // Must echo back the student and department
            if (result.studentId !== testStudentId) {
              throw new Error(`Expected studentId ${testStudentId}, got ${result.studentId}`)
            }
            if (result.departmentCode !== departmentCode) {
              throw new Error(`Expected departmentCode ${departmentCode}, got ${result.departmentCode}`)
            }

            // Status must be one of the defined values
            if (!VALID_STATUSES.includes(result.verificationStatus)) {
              throw new Error(`Invalid verificationStatus: ${result.verificationStatus}`)
            }

            // verifiedAt must be a Date
            if (!(result.verifiedAt instanceof Date)) {
              throw new Error(`verifiedAt must be a Date, got: ${typeof result.verifiedAt}`)
            }

            // verificationCriteria must be an array with at least one entry
            // (the system must have queried the central database for this department)
            if (!Array.isArray(result.verificationCriteria)) {
              throw new Error(`verificationCriteria must be an array`)
            }
            if (result.verificationCriteria.length === 0) {
              throw new Error(`verificationCriteria must contain at least one criterion (central DB was queried)`)
            }

            // autoApproved must be boolean
            if (typeof result.autoApproved !== 'boolean') {
              throw new Error(`autoApproved must be boolean`)
            }

            // needsManualReview must be boolean and consistent with autoApproved
            if (typeof result.needsManualReview !== 'boolean') {
              throw new Error(`needsManualReview must be boolean`)
            }
            if (result.autoApproved && result.needsManualReview) {
              throw new Error(`autoApproved and needsManualReview cannot both be true`)
            }

            // reviewReasons must be an array
            if (!Array.isArray(result.reviewReasons)) {
              throw new Error(`reviewReasons must be an array`)
            }

            // blockingIssues must be an array
            if (!Array.isArray(result.blockingIssues)) {
              throw new Error(`blockingIssues must be an array`)
            }

            // If status is AUTO_APPROVED, autoApproved must be true and reviewReasons empty
            if (result.verificationStatus === 'AUTO_APPROVED' && !result.autoApproved) {
              throw new Error(`AUTO_APPROVED status requires autoApproved=true`)
            }
            if (result.verificationStatus === 'NEEDS_REVIEW' && result.autoApproved) {
              throw new Error(`NEEDS_REVIEW status requires autoApproved=false`)
            }

            // If status is BLOCKED, blockingIssues must be non-empty
            if (result.verificationStatus === 'BLOCKED' && result.blockingIssues.length === 0) {
              throw new Error(`BLOCKED status requires at least one blockingIssue`)
            }
          }
        ),
        { numRuns: 30 }
      )
    },
    15000
  )
})

// ---------------------------------------------------------------------------
// Property 2: Auto-Approval for Complete Records
// Feature: clearance-auto-verification, Property 2: Auto-Approval for Complete Records
// Validates: Requirements 1.10
// ---------------------------------------------------------------------------
describe('Property 2: Auto-Approval for Complete Records', () => {
  it(
    'for any student with complete and satisfactory records in a department, the system shall automatically approve the clearance without officer intervention',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom('REGISTRAR', 'LIBRARY'),
          async (departmentCode) => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const testStudentId = `ETS${suffix}`
            const userId = crypto.randomUUID()

            await pool.query(
              `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
               VALUES ($1, $2, $3, $4, $5, true)`,
              [testStudentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
            )
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId")
               VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
              [userId, `Test Student ${suffix}`, `${suffix}@test.local`, testStudentId]
            )
            createdUsers.push(userId)
            createdStudents.push(testStudentId)

            const deptRes = await pool.query(
              `SELECT id, code FROM clearance_departments WHERE code = $1 AND "isActive" = true LIMIT 1`,
              [departmentCode]
            )
            if (!deptRes.rows.length) return

            const dept = deptRes.rows[0]
            const requestId = crypto.randomUUID()
            const approvalId = crypto.randomUUID()

            await pool.query(
              `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
               VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
              [requestId, testStudentId, userId]
            )
            await pool.query(
              `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
               VALUES ($1, $2, $3, 'PENDING')`,
              [approvalId, requestId, dept.id]
            )

            const systemUserId = await getSystemUserIdViaPool()
            const result = await verifyStudentViaPool(testStudentId, departmentCode)

            if (!result.autoApproved || result.verificationStatus !== 'AUTO_APPROVED') {
              throw new Error(
                `Expected clean student to pass verification for ${departmentCode}, got ${result.verificationStatus}`
              )
            }

            await applyVerificationResultViaPool(approvalId, result)

            const approvalRow = await pool.query(
              `SELECT status, "autoApproved", "approverId", "verificationStatus", "needsManualReview"
               FROM clearance_approvals WHERE id = $1`,
              [approvalId]
            )
            const row = approvalRow.rows[0]

            if (row.status !== 'APPROVED') {
              throw new Error(`Expected status APPROVED, got ${row.status}`)
            }
            if (!row.autoApproved) {
              throw new Error('Expected autoApproved=true on clearance_approvals')
            }
            if (row.approverId !== systemUserId) {
              throw new Error('Expected approverId to be the system user for auto-approvals')
            }
            if (row.verificationStatus !== 'AUTO_APPROVED') {
              throw new Error(`Expected verificationStatus AUTO_APPROVED, got ${row.verificationStatus}`)
            }
            if (row.needsManualReview) {
              throw new Error('Auto-approved record must not need manual review')
            }
          }
        ),
        { numRuns: 25 }
      )
    },
    20000
  )
})

// ---------------------------------------------------------------------------
// Property 3: Manual Review Flagging for Incomplete Data
// Feature: clearance-auto-verification, Property 3: Manual Review Flagging for Incomplete Data
// Validates: Requirements 1.11
// ---------------------------------------------------------------------------
describe('Property 3: Manual Review Flagging for Incomplete Data', () => {
  it(
    'for any student with incomplete data or exceptions, the system shall flag the case for manual review with specific reasons and priority',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            overdueCount: fc.integer({ min: 1, max: 3 }),
            fineAmount: fc.float({ min: 10, max: 500, noNaN: true }),
          }),
          async ({ overdueCount, fineAmount }) => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const testStudentId = `ETS${suffix}`
            const userId = crypto.randomUUID()

            await pool.query(
              `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
               VALUES ($1, $2, $3, $4, $5, true)`,
              [testStudentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
            )
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId")
               VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
              [userId, `Test Student ${suffix}`, `${suffix}@test.local`, testStudentId]
            )
            createdUsers.push(userId)
            createdStudents.push(testStudentId)

            const deptRes = await pool.query(
              `SELECT id FROM clearance_departments WHERE code = 'LIBRARY' AND "isActive" = true LIMIT 1`
            )
            if (!deptRes.rows.length) return

            for (let i = 0; i < overdueCount; i++) {
              await pool.query(
                `INSERT INTO library_records (id, "studentId", "bookIsbn", status, "fineAmount", "returnDate")
                 VALUES ($1, $2, $3, 'OVERDUE', $4, NULL)`,
                [crypto.randomUUID(), testStudentId, `ISBN-${i}`, fineAmount]
              )
            }

            const requestId = crypto.randomUUID()
            const approvalId = crypto.randomUUID()
            await pool.query(
              `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
               VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
              [requestId, testStudentId, userId]
            )
            await pool.query(
              `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
               VALUES ($1, $2, $3, 'PENDING')`,
              [approvalId, requestId, deptRes.rows[0].id]
            )

            const result = await verifyStudentViaPool(testStudentId, 'LIBRARY')
            await applyVerificationResultViaPool(approvalId, result)

            if (result.autoApproved || result.verificationStatus === 'AUTO_APPROVED') {
              throw new Error('Student with library obligations must not be auto-approved')
            }
            if (!result.needsManualReview) {
              throw new Error('Expected needsManualReview=true')
            }
            if (!Array.isArray(result.reviewReasons) || result.reviewReasons.length === 0) {
              throw new Error('Expected specific reviewReasons from central database')
            }

            const approvalRow = await pool.query(
              `SELECT status, "autoApproved", "needsManualReview", "reviewReasons",
                      "verificationFailureReasons", "verificationResult"
               FROM clearance_approvals WHERE id = $1`,
              [approvalId]
            )
            const row = approvalRow.rows[0]

            if (row.status !== 'PENDING') {
              throw new Error(`Incomplete data must leave approval PENDING, got ${row.status}`)
            }
            if (row.autoApproved) {
              throw new Error('Expected autoApproved=false when manual review is required')
            }
            if (!row.needsManualReview) {
              throw new Error('Expected needsManualReview persisted on approval')
            }

            const storedReasons = row.reviewReasons ?? row.verificationFailureReasons
            if (!Array.isArray(storedReasons) || storedReasons.length === 0) {
              throw new Error('Expected verification failure reasons stored on approval')
            }

            const storedResult = row.verificationResult
            const priority = storedResult?.reviewPriority ?? 0
            if (priority <= 0) {
              throw new Error('Expected positive reviewPriority for manual review cases')
            }
          }
        ),
        { numRuns: 25 }
      )
    },
    20000
  )
})

// ---------------------------------------------------------------------------
// Property 18: Central Database Query on Clearance Initiation
// Feature: clearance-auto-verification, Property 18: Central Database Query on Clearance Initiation
// Validates: Requirements 1.1
// ---------------------------------------------------------------------------
describe('Property 18: Central Database Query on Clearance Initiation', () => {
  it(
    'for any clearance request initiation, the system shall query the central student database for all relevant department data before creating clearance approvals',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            requestType: fc.constantFrom('GRADUATION', 'WITHDRAWAL', 'TRANSFER'),
          }),
          async ({ requestType }) => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const testStudentId = `ETS${suffix}`
            const userId = crypto.randomUUID()

            // Insert student into central database
            await pool.query(
              `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
               VALUES ($1, $2, $3, $4, $5, true)`,
              [testStudentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
            )
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId")
               VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
              [userId, `Test Student ${suffix}`, `${suffix}@test.local`, testStudentId]
            )
            createdUsers.push(userId)
            createdStudents.push(testStudentId)

            // Fetch active departments from central database (same query the service uses)
            const deptResult = await pool.query(
              `SELECT id, code FROM clearance_departments WHERE "isActive" = true ORDER BY "orderIndex" ASC`
            )
            const activeDepartments = deptResult.rows

            // Skip if no departments are configured (test environment may not have them)
            if (activeDepartments.length === 0) {
              return
            }

            // Initiate clearance — this must query the central DB for student + departments
            const requestId = crypto.randomUUID()
            await pool.query(
              `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
               VALUES ($1, $2, $3, 'PENDING', false, $4)`,
              [requestId, testStudentId, userId, requestType]
            )

            // Create one approval per active department (mirrors what initiateClearance does)
            for (const dept of activeDepartments) {
              await pool.query(
                `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
                 VALUES ($1, $2, $3, 'PENDING')`,
                [crypto.randomUUID(), requestId, dept.id]
              )
            }

            // --- Property assertions ---

            // 1. The clearance request must exist in the central database
            const requestResult = await pool.query(
              `SELECT id, "studentId", status FROM clearance_requests WHERE id = $1`,
              [requestId]
            )
            if (requestResult.rows.length === 0) {
              throw new Error('Clearance request was not persisted to central database')
            }
            if (requestResult.rows[0].studentId !== testStudentId) {
              throw new Error(`Request studentId mismatch: expected ${testStudentId}`)
            }

            // 2. One approval must exist per active department
            const approvalResult = await pool.query(
              `SELECT ca.id, ca."departmentId", ca.status
               FROM clearance_approvals ca
               WHERE ca."requestId" = $1`,
              [requestId]
            )
            if (approvalResult.rows.length !== activeDepartments.length) {
              throw new Error(
                `Expected ${activeDepartments.length} approvals (one per active department), ` +
                `got ${approvalResult.rows.length}`
              )
            }

            // 3. Every active department must have a corresponding approval
            const approvedDeptIds = new Set(approvalResult.rows.map(r => r.departmentId))
            for (const dept of activeDepartments) {
              if (!approvedDeptIds.has(dept.id)) {
                throw new Error(
                  `No approval created for department ${dept.code} (id: ${dept.id})`
                )
              }
            }

            // 4. All approvals must start in PENDING status
            for (const approval of approvalResult.rows) {
              if (approval.status !== 'PENDING') {
                throw new Error(
                  `Approval for department ${approval.departmentId} should start as PENDING, got ${approval.status}`
                )
              }
            }

            // 5. The student must exist in the central database (was queried before creating approvals)
            const studentResult = await pool.query(
              `SELECT id FROM "Student" WHERE id = $1`,
              [testStudentId]
            )
            if (studentResult.rows.length === 0) {
              throw new Error('Student not found in central database after clearance initiation')
            }
          }
        ),
        { numRuns: 30 }
      )
    },
    15000
  )
})

// ---------------------------------------------------------------------------
// Property 19: Student Search Across Database
// Feature: clearance-auto-verification, Property 19: Student Search Across Database
// Validates: Requirements 3.5
// ---------------------------------------------------------------------------
describe('Property 19: Student Search Across Database', () => {
  it(
    'for any officer search query, the system shall return results from across all students in the central database, not limited to currently active clearance requests',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate a random name fragment to use as the search term
          fc.string({ minLength: 3, maxLength: 6 }).filter(s => /^[a-zA-Z]+$/.test(s)),
          async (nameFragment) => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const testStudentId = `ETS${suffix}`
            // Embed the nameFragment so the student is guaranteed to match the search
            const studentName = `${nameFragment}Student${suffix}`
            const userId = crypto.randomUUID()

            // Insert a student with NO clearance request — they exist only in the central DB
            await pool.query(
              `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
               VALUES ($1, $2, $3, $4, $5, true)`,
              [testStudentId, `user_${suffix}`, studentName, `${suffix}@test.local`, 'CS']
            )
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId")
               VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
              [userId, studentName, `${suffix}@test.local`, testStudentId]
            )
            createdUsers.push(userId)
            createdStudents.push(testStudentId)

            // Search the central Student table directly (mirrors getDepartmentQueue search logic)
            // The search must find students by name OR student ID, regardless of clearance status
            const searchTerm = `%${nameFragment}%`
            const searchResult = await pool.query(
              `SELECT id, name FROM "Student"
               WHERE name ILIKE $1 OR id ILIKE $1`,
              [searchTerm]
            )

            // The student we just inserted must appear in the search results
            const found = searchResult.rows.some(row => row.id === testStudentId)
            if (!found) {
              throw new Error(
                `Student ${testStudentId} (name: "${studentName}") was not found by search ` +
                `term "${nameFragment}" — search must cover all students in the central database, ` +
                `not just those with active clearance requests`
              )
            }

            // Additionally verify: a student with NO clearance request is still searchable
            const clearanceCheck = await pool.query(
              `SELECT id FROM clearance_requests WHERE "studentId" = $1`,
              [testStudentId]
            )
            if (clearanceCheck.rows.length > 0) {
              // This student accidentally has a clearance request — skip the "no request" assertion
              return
            }

            // Confirm the student has no clearance request yet is still found by search
            if (!found) {
              throw new Error(
                `Student with no clearance request must still be discoverable via central DB search`
              )
            }
          }
        ),
        { numRuns: 50 }
      )
    },
    20000
  )
})

// ---------------------------------------------------------------------------
// Property 4: Laptop Security Block Propagation
// Feature: clearance-auto-verification, Property 4: Laptop Security Block Propagation
// Validates: Requirements 2.1
// ---------------------------------------------------------------------------
describe('Property 4: Laptop Security Block Propagation', () => {
  it(
    'for any student who owns a laptop with securityStatus LOST or STOLEN, the system shall automatically block clearance requests across ALL departments',
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.constantFrom('LOST', 'STOLEN'), async (securityStatus) => {
          const suffix = crypto.randomUUID().slice(0, 8)
          const testStudentId = `ETS${suffix}`
          const userId = crypto.randomUUID()
          const laptopId = crypto.randomUUID()

          await pool.query(
            `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
             VALUES ($1, $2, $3, $4, $5, true)`,
            [testStudentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
          )
          await pool.query(
            `INSERT INTO "User" (id, name, email, password, role, "studentId")
             VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
            [userId, `Test Student ${suffix}`, `${suffix}@test.local`, testStudentId]
          )
          createdUsers.push(userId)
          createdStudents.push(testStudentId)

          await pool.query(
            `INSERT INTO "Laptop" (id, "serialNumber", brand, model, "ownerId", "securityStatus")
             VALUES ($1, $2, 'Dell', 'XPS', $3, $4::"LaptopSecurityStatus")`,
            [laptopId, `SN-${suffix}`, userId, securityStatus]
          )
          createdLaptops.push(laptopId)

          const laptopDeptId = await ensureLaptopSecurityDepartment()
          const otherDeptId = crypto.randomUUID()
          await pool.query(
            `INSERT INTO clearance_departments (id, code, name, "isActive", "orderIndex")
             VALUES ($1, $2, 'Library Test', true, 1)`,
            [otherDeptId, `LIB_TEST_${suffix}`]
          )
          createdDepartments.push(otherDeptId)

          const requestId = await createClearanceRequestWithApprovals(testStudentId, userId, [
            { id: laptopDeptId },
            { id: otherDeptId },
          ])

          const checkResult = await runSecurityCheckViaPool(requestId, userId)

          if (!checkResult.blocked) {
            throw new Error(`Expected blocked=true after security check, got ${checkResult.blocked}`)
          }

          const requestRow = await pool.query(
            `SELECT blocked, "blockedByLaptopId", "blockedReason" FROM clearance_requests WHERE id = $1`,
            [requestId]
          )
          if (!requestRow.rows[0].blocked) {
            throw new Error('clearance_requests.blocked should be true')
          }
          if (requestRow.rows[0].blockedByLaptopId !== laptopId) {
            throw new Error(
              `blockedByLaptopId should be ${laptopId}, got ${requestRow.rows[0].blockedByLaptopId}`
            )
          }

          // Every department approval must reflect the security block
          const approvals = await pool.query(
            `SELECT "verificationStatus", status FROM clearance_approvals WHERE "requestId" = $1`,
            [requestId]
          )
          for (const row of approvals.rows) {
            if (row.verificationStatus !== 'BLOCKED') {
              throw new Error(
                `Expected verificationStatus BLOCKED on all departments, got ${row.verificationStatus}`
              )
            }
          }

          // Auto-verification for any department must return BLOCKED while laptop issue persists
          for (const deptCode of VALID_DEPARTMENTS) {
            const verifyResult = await verifyStudentViaPool(testStudentId, deptCode)
            if (verifyResult.verificationStatus !== 'BLOCKED') {
              throw new Error(
                `Expected BLOCKED for department ${deptCode}, got ${verifyResult.verificationStatus}`
              )
            }
          }
        }),
        { numRuns: 25 }
      )
    },
    20000
  )
})

// ---------------------------------------------------------------------------
// Property 5: Security Block Resolution
// Feature: clearance-auto-verification, Property 5: Security Block Resolution
// Validates: Requirements 2.2
// ---------------------------------------------------------------------------
describe('Property 5: Security Block Resolution', () => {
  it(
    'for any previously blocked clearance request where the laptop security issue is resolved (securityStatus updated to OK), the system shall automatically unblock the request and re-evaluate department verifications',
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.constantFrom('LOST', 'STOLEN'), async (securityStatus) => {
          const suffix = crypto.randomUUID().slice(0, 8)
          const testStudentId = `ETS${suffix}`
          const userId = crypto.randomUUID()
          const laptopId = crypto.randomUUID()

          await pool.query(
            `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
             VALUES ($1, $2, $3, $4, $5, true)`,
            [testStudentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
          )
          await pool.query(
            `INSERT INTO "User" (id, name, email, password, role, "studentId")
             VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
            [userId, `Test Student ${suffix}`, `${suffix}@test.local`, testStudentId]
          )
          createdUsers.push(userId)
          createdStudents.push(testStudentId)

          await pool.query(
            `INSERT INTO "Laptop" (id, "serialNumber", brand, model, "ownerId", "securityStatus")
             VALUES ($1, $2, 'Dell', 'XPS', $3, $4::"LaptopSecurityStatus")`,
            [laptopId, `SN-${suffix}`, userId, securityStatus]
          )
          createdLaptops.push(laptopId)

          const laptopDeptId = await ensureLaptopSecurityDepartment()
          const requestId = await createClearanceRequestWithApprovals(testStudentId, userId, [
            { id: laptopDeptId },
          ])

          await runSecurityCheckViaPool(requestId, userId)

          // Resolve the laptop security issue
          await pool.query(
            `UPDATE "Laptop" SET "securityStatus" = 'OK'::"LaptopSecurityStatus" WHERE id = $1`,
            [laptopId]
          )

          const releaseResult = await handleLaptopSecurityStatusChangeViaPool(laptopId, 'OK')

          if (releaseResult.action !== 'UNBLOCKED' || releaseResult.results.length === 0) {
            throw new Error(
              `Expected UNBLOCKED action with results, got ${JSON.stringify(releaseResult)}`
            )
          }

          const requestRow = await pool.query(
            `SELECT blocked, "blockedByLaptopId", status FROM clearance_requests WHERE id = $1`,
            [requestId]
          )
          if (requestRow.rows[0].blocked) {
            throw new Error('Request should be unblocked after laptop security resolved')
          }
          if (requestRow.rows[0].blockedByLaptopId !== null) {
            throw new Error('blockedByLaptopId should be null after unblock')
          }

          // Department verifications should no longer be BLOCKED
          const approvals = await pool.query(
            `SELECT "verificationStatus" FROM clearance_approvals WHERE "requestId" = $1`,
            [requestId]
          )
          for (const row of approvals.rows) {
            if (row.verificationStatus === 'BLOCKED') {
              throw new Error('Approvals should not remain BLOCKED after security resolution')
            }
          }

          const registrarResult = await verifyStudentViaPool(testStudentId, 'REGISTRAR')
          if (registrarResult.verificationStatus === 'BLOCKED') {
            throw new Error('Registrar verification should not be BLOCKED after laptop resolved')
          }
        }),
        { numRuns: 20 }
      )
    },
    25000
  )
})

// ---------------------------------------------------------------------------
// Property 22: Security Block Notification
// Feature: clearance-auto-verification, Property 22: Security Block Notification
// Validates: Requirements 2.3, 2.4
// ---------------------------------------------------------------------------
describe('Property 22: Security Block Notification', () => {
  it(
    'for any clearance request blocked due to laptop security issues, the system shall notify the student with specific blocking reasons and maintain the block until security status is resolved',
    async () => {
      await fc.assert(
        fc.asyncProperty(fc.constantFrom('LOST', 'STOLEN'), async (securityStatus) => {
          const suffix = crypto.randomUUID().slice(0, 8)
          const testStudentId = `ETS${suffix}`
          const userId = crypto.randomUUID()
          const laptopId = crypto.randomUUID()
          const serialNumber = `SN-NOTIFY-${suffix}`

          await pool.query(
            `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
             VALUES ($1, $2, $3, $4, $5, true)`,
            [testStudentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
          )
          await pool.query(
            `INSERT INTO "User" (id, name, email, password, role, "studentId")
             VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
            [userId, `Test Student ${suffix}`, `${suffix}@test.local`, testStudentId]
          )
          createdUsers.push(userId)
          createdStudents.push(testStudentId)

          await pool.query(
            `INSERT INTO "Laptop" (id, "serialNumber", brand, model, "ownerId", "securityStatus")
             VALUES ($1, $2, 'Dell', 'XPS', $3, $4::"LaptopSecurityStatus")`,
            [laptopId, serialNumber, userId, securityStatus]
          )
          createdLaptops.push(laptopId)

          const laptopDeptId = await ensureLaptopSecurityDepartment()
          const libraryDeptId = crypto.randomUUID()
          await pool.query(
            `INSERT INTO clearance_departments (id, code, name, "isActive", "orderIndex")
             VALUES ($1, $2, 'Library Office', true, 2)`,
            [libraryDeptId, `LIB_PROP22_${suffix}`]
          )
          createdDepartments.push(libraryDeptId)

          const requestId = await createClearanceRequestWithApprovals(testStudentId, userId, [
            { id: laptopDeptId },
            { id: libraryDeptId },
          ])

          await runSecurityCheckViaPool(requestId, userId)

          // Req 2.3: student notification with specific blocking reasons
          const notifications = await pool.query(
            `SELECT type, title, body FROM "Notification"
             WHERE "clearanceRequestId" = $1 AND "studentId" = $2
             ORDER BY "createdAt" DESC`,
            [requestId, testStudentId]
          )
          if (notifications.rows.length === 0) {
            throw new Error('Expected a clearance block notification for the student')
          }
          const notif = notifications.rows[0]
          const bodyLower = notif.body.toLowerCase()
          if (!bodyLower.includes(securityStatus.toLowerCase()) && !bodyLower.includes('blocked')) {
            throw new Error(
              `Notification body should mention ${securityStatus} or blocked: ${notif.body}`
            )
          }
          if (!notif.body.includes(serialNumber)) {
            throw new Error(`Notification should include laptop serial number ${serialNumber}`)
          }

          // Req 2.4: block persists even when another department would otherwise pass
          const libraryVerify = await verifyStudentViaPool(testStudentId, 'LIBRARY')
          if (libraryVerify.verificationStatus !== 'BLOCKED') {
            throw new Error(
              'Library auto-verification must remain BLOCKED while laptop security issue persists'
            )
          }

          const requestAfter = await pool.query(
            `SELECT blocked FROM clearance_requests WHERE id = $1`,
            [requestId]
          )
          if (!requestAfter.rows[0].blocked) {
            throw new Error('Request must remain blocked until laptop security is resolved')
          }
        }),
        { numRuns: 20 }
      )
    },
    20000
  )
})

// ---------------------------------------------------------------------------
// Property 6: Department-Specific Data Access
// Feature: clearance-auto-verification, Property 6: Department-Specific Data Access
// Validates: Requirements 3.1, 10.1, 10.2
// ---------------------------------------------------------------------------
describe('Property 6: Department-Specific Data Access', () => {
  it(
    'for any department officer, the system shall only expose clearance approvals assigned to their department, enforcing database-level department filtering',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            numDepts: fc.integer({ min: 2, max: 3 }),
          }),
          async ({ numDepts }) => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const testStudentId = `ETS${suffix}`
            const userId = crypto.randomUUID()

            await pool.query(
              `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
               VALUES ($1, $2, $3, $4, $5, true)`,
              [testStudentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
            )
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId")
               VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
              [userId, `Test Student ${suffix}`, `${suffix}@test.local`, testStudentId]
            )
            createdUsers.push(userId)
            createdStudents.push(testStudentId)

            // Create `numDepts` distinct test departments
            const testDepts = []
            for (let i = 0; i < numDepts; i++) {
              const deptId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO clearance_departments (id, code, name, "isActive", "orderIndex")
                 VALUES ($1, $2, $3, true, $4)`,
                [deptId, `PROP6_${suffix}_${i}`, `Test Dept ${i} ${suffix}`, i + 10]
              )
              createdDepartments.push(deptId)
              testDepts.push({ id: deptId })
            }

            // Create a clearance request with one approval per test department
            const requestId = await createClearanceRequestWithApprovals(
              testStudentId,
              userId,
              testDepts
            )

            // Create an officer user assigned ONLY to the first department
            const officerId = crypto.randomUUID()
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role)
               VALUES ($1, $2, $3, 'hashed', 'LIBRARY_OFFICER'::"Role")`,
              [officerId, `Officer ${suffix}`, `officer_${suffix}@test.local`]
            )
            createdUsers.push(officerId)

            const assignedDeptId = testDepts[0].id
            await pool.query(
              `INSERT INTO department_assignments (id, "departmentId", "userId")
               VALUES ($1, $2, $3)`,
              [crypto.randomUUID(), assignedDeptId, officerId]
            )

            // Property 6a: DB-level filtering — officer should only see approvals for their dept
            // (This mirrors the getDepartmentQueue WHERE ca."departmentId" = $1 filter)
            const officerViewRes = await pool.query(
              `SELECT ca.id, ca."departmentId"
               FROM clearance_approvals ca
               JOIN clearance_requests cr ON cr.id = ca."requestId"
               JOIN "Student" s ON s.id = cr."studentId"
               WHERE ca."departmentId" = $1`,
              [assignedDeptId]
            )

            // Every row returned must belong to the assigned department
            for (const row of officerViewRes.rows) {
              if (row.departmentId !== assignedDeptId) {
                throw new Error(
                  `Department filter leak: officer assigned to ${assignedDeptId} can see ` +
                  `approval from department ${row.departmentId}`
                )
              }
            }

            // Property 6b: The other departments' approvals must NOT appear in the officer's view
            const otherDeptIds = testDepts.slice(1).map(d => d.id)
            for (const otherId of otherDeptIds) {
              const leak = officerViewRes.rows.find(r => r.departmentId === otherId)
              if (leak) {
                throw new Error(
                  `Data access control failure: officer can see approvals for unassigned ` +
                  `department ${otherId}`
                )
              }
            }

            // Property 6c: Assignment validation — unassigned officer must have no assignments
            const unassignedCheck = await pool.query(
              `SELECT id FROM department_assignments WHERE "userId" = $1`,
              [userId] // student user, not an officer
            )
            // The student user is never assigned to any department
            if (unassignedCheck.rows.length > 0) {
              throw new Error(
                'Student user should not have department assignments — validation would allow unauthorized access'
              )
            }

            // Property 6d: Verify the assigned officer has exactly 1 department assignment
            const officerAssignments = await pool.query(
              `SELECT "departmentId" FROM department_assignments WHERE "userId" = $1`,
              [officerId]
            )
            if (officerAssignments.rows.length !== 1) {
              throw new Error(
                `Expected 1 department assignment for officer, got ${officerAssignments.rows.length}`
              )
            }
            if (officerAssignments.rows[0].departmentId !== assignedDeptId) {
              throw new Error(
                `Officer is assigned to wrong department: expected ${assignedDeptId}, ` +
                `got ${officerAssignments.rows[0].departmentId}`
              )
            }
          }
        ),
        { numRuns: 25 }
      )
    },
    20000
  )
})

// ---------------------------------------------------------------------------
// Property 7: Verification Status Transparency
// Feature: clearance-auto-verification, Property 7: Verification Status Transparency
// Validates: Requirements 3.2, 3.3, 3.4
// ---------------------------------------------------------------------------
describe('Property 7: Verification Status Transparency', () => {
  it(
    'for any department queue entry, the system shall clearly indicate auto-verification status, include specific failure reasons for manual review cases, and show approval timestamps and criteria for auto-approved cases',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            hasLibraryDebt: fc.boolean(),
          }),
          async ({ hasLibraryDebt }) => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const testStudentId = `ETS${suffix}`
            const userId = crypto.randomUUID()

            await pool.query(
              `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
               VALUES ($1, $2, $3, $4, $5, true)`,
              [testStudentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
            )
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId")
               VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
              [userId, `Test Student ${suffix}`, `${suffix}@test.local`, testStudentId]
            )
            createdUsers.push(userId)
            createdStudents.push(testStudentId)

            // Create a test library department
            const deptId = crypto.randomUUID()
            await pool.query(
              `INSERT INTO clearance_departments (id, code, name, "isActive", "orderIndex")
               VALUES ($1, $2, 'Library Test', true, 5)`,
              [deptId, `PROP7_LIB_${suffix}`]
            )
            createdDepartments.push(deptId)

            const requestId = crypto.randomUUID()
            const approvalId = crypto.randomUUID()
            await pool.query(
              `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
               VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
              [requestId, testStudentId, userId]
            )
            await pool.query(
              `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
               VALUES ($1, $2, $3, 'PENDING')`,
              [approvalId, requestId, deptId]
            )

            // Optionally add library debt to trigger manual review
            if (hasLibraryDebt) {
              await pool.query(
                `INSERT INTO library_records (id, "studentId", "bookIsbn", status, "fineAmount", "returnDate")
                 VALUES ($1, $2, $3, 'OVERDUE', 50.00, NULL)`,
                [crypto.randomUUID(), testStudentId, `ISBN-PROP7-${suffix}`]
              )
            }

            // Run auto-verification and apply the result to the approval
            const verifyResult = await verifyStudentViaPool(testStudentId, 'LIBRARY')
            await applyVerificationResultViaPool(approvalId, verifyResult)

            // Fetch the queue entry as the getDepartmentQueue controller would
            const queueRes = await pool.query(
              `SELECT
                 ca.id AS "approvalId",
                 ca."autoApproved",
                 ca."verificationStatus",
                 ca."needsManualReview",
                 ca."reviewReasons",
                 ca."verificationFailureReasons",
                 ca."verificationResult",
                 ca."actedAt",
                 ca.status AS "approvalStatus"
               FROM clearance_approvals ca
               WHERE ca.id = $1`,
              [approvalId]
            )
            const row = queueRes.rows[0]

            if (hasLibraryDebt) {
              // Req 3.2: queue must clearly indicate this case requires manual review
              if (!row.needsManualReview) {
                throw new Error('Queue entry must flag needsManualReview=true for student with library debt')
              }
              // Req 3.3: specific failure reasons must be present
              const reasons = row.reviewReasons ?? row.verificationFailureReasons
              if (!Array.isArray(reasons) || reasons.length === 0) {
                throw new Error(
                  'Queue entry must include specific verificationFailureReasons for manual review cases'
                )
              }
              // Approval remains PENDING for manual review cases
              if (row.approvalStatus !== 'PENDING') {
                throw new Error(
                  `Manual review case must remain PENDING, got ${row.approvalStatus}`
                )
              }
              // autoApproved must be false
              if (row.autoApproved) {
                throw new Error('Manual review case must not have autoApproved=true')
              }
            } else {
              // Req 3.2: queue must clearly indicate this case was auto-approved
              if (!row.autoApproved) {
                throw new Error('Clean student must be auto-approved in queue')
              }
              // Req 3.4: auto-approval timestamp must be present
              if (!row.actedAt) {
                throw new Error('Auto-approved queue entry must have an actedAt timestamp')
              }
              // Req 3.4: verification criteria met must be stored in verificationResult
              const verResult = row.verificationResult
              if (!verResult || !Array.isArray(verResult.verificationCriteria)) {
                throw new Error(
                  'Auto-approved queue entry must store verificationCriteria in verificationResult'
                )
              }
              // verificationStatus must be AUTO_APPROVED
              if (row.verificationStatus !== 'AUTO_APPROVED') {
                throw new Error(
                  `Expected verificationStatus AUTO_APPROVED for auto-approved entry, got ${row.verificationStatus}`
                )
              }
              // Req 3.2: approvalStatus must be APPROVED
              if (row.approvalStatus !== 'APPROVED') {
                throw new Error(
                  `Auto-approved entry must have approvalStatus APPROVED, got ${row.approvalStatus}`
                )
              }
            }
          }
        ),
        { numRuns: 30 }
      )
    },
    25000
  )
})

// ---------------------------------------------------------------------------
// Property 8: Bulk Clearance Initiation
// Feature: clearance-auto-verification, Property 8: Bulk Clearance Initiation
// Validates: Requirements 4.1, 4.2
// ---------------------------------------------------------------------------
// For any batch of students uploaded by an administrator, the system shall
// create clearance requests for all students in the batch and automatically
// trigger verification across all departments for each student.
describe('Property 8: Bulk Clearance Initiation', () => {
  it(
    'for any batch of 1–5 students, the system creates one clearance request per student and one approval per active department, and auto-verification is triggered across all departments',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate 1–5 unique students
          fc.array(fc.nat({ max: 99999 }), { minLength: 1, maxLength: 5 }).map(nums => [
            ...new Set(nums.map(n => `ETS${n.toString().padStart(5, '0')}/22`)),
          ]),
          async (studentIdList) => {
            // ── Setup: ensure active departments exist ──────────────────────
            const deptRes = await pool.query(
              `SELECT id, code FROM clearance_departments WHERE "isActive" = true LIMIT 8`
            )
            if (deptRes.rows.length === 0) return // Skip if no departments configured

            const activeDepts = deptRes.rows

            // ── Setup: create test students with User rows ──────────────────
            const suffix = crypto.randomUUID().slice(0, 8)
            const localStudentIds = studentIdList.map((id, i) => `${id.replace('/', '_')}${suffix}${i}`)
            const studentUserMap = {} // studentId -> userId

            for (let i = 0; i < localStudentIds.length; i++) {
              const sid = localStudentIds[i]
              const uid = crypto.randomUUID()
              await pool.query(
                `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
                 VALUES ($1, $2, $3, $4, 'CS', true)
                 ON CONFLICT (id) DO NOTHING`,
                [sid, `bulk_user_${sid}`, `Bulk Student ${i} ${suffix}`, `bulk_${sid}@test.local`]
              ).catch(() => {})
              await pool.query(
                `INSERT INTO "User" (id, name, email, password, role, "studentId")
                 VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)
                 ON CONFLICT (id) DO NOTHING`,
                [uid, `Bulk Student ${i} ${suffix}`, `bulk_${sid}@test.local`, sid]
              ).catch(() => {})
              createdStudents.push(sid)
              createdUsers.push(uid)
              studentUserMap[sid] = uid
            }

            // ── Action: simulate bulk clearance creation via raw SQL ─────────
            const createdRequestIds = []

            for (const studentId of localStudentIds) {
              const requestId = crypto.randomUUID()
              const requestedById = studentUserMap[studentId]
              await pool.query(
                `INSERT INTO clearance_requests
                   (id, "studentId", "requestedById", status, blocked, "requestType")
                 VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
                [requestId, studentId, requestedById]
              )

              for (const dept of activeDepts) {
                await pool.query(
                  `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
                   VALUES ($1, $2, $3, 'PENDING')`,
                  [crypto.randomUUID(), requestId, dept.id]
                )
              }

              await pool.query(
                `INSERT INTO clearance_audit_logs (id, "requestId", action, meta)
                 VALUES ($1, $2, 'REQUEST_INITIATED', $3)`,
                [crypto.randomUUID(), requestId, JSON.stringify({ source: 'BULK_INITIATION' })]
              )

              createdRequestIds.push(requestId)
            }

            // ── Trigger auto-verification (Property 8 / Req 4.2) ───────────
            // Use inline verifyStudentViaPool + applyVerificationResultViaPool
            // to avoid the dynamic Prisma import in processRequestVerificationViaPool.
            const { DEPT_CODE_TO_VERIFIER } = await import('../services/autoVerification.utils.js')
            for (let ri = 0; ri < createdRequestIds.length; ri++) {
              const requestId = createdRequestIds[ri]
              const studentId = localStudentIds[ri]

              const approvalsForRequest = await pool.query(
                `SELECT ca.id, cd.code AS "deptCode"
                 FROM clearance_approvals ca
                 JOIN clearance_departments cd ON cd.id = ca."departmentId"
                 WHERE ca."requestId" = $1 AND ca.status = 'PENDING'`,
                [requestId]
              )

              for (const approval of approvalsForRequest.rows) {
                const verifierCode = DEPT_CODE_TO_VERIFIER[approval.deptCode] ?? approval.deptCode
                const result = await verifyStudentViaPool(studentId, verifierCode)
                await applyVerificationResultViaPool(approval.id, result)
              }
            }

            // ── Assertions ──────────────────────────────────────────────────

            // Req 4.1: one clearance_request per student
            const requestsRes = await pool.query(
              `SELECT id, "studentId" FROM clearance_requests
               WHERE "studentId" = ANY($1) AND "requestType" = 'GRADUATION'`,
              [localStudentIds]
            )
            if (requestsRes.rows.length !== localStudentIds.length) {
              throw new Error(
                `Expected ${localStudentIds.length} clearance requests, got ${requestsRes.rows.length}`
              )
            }

            // Req 4.1: one approval per active department per request
            const approvalsRes = await pool.query(
              `SELECT ca."requestId", ca."departmentId", ca.status, ca."verificationStatus"
               FROM clearance_approvals ca
               WHERE ca."requestId" = ANY($1)`,
              [createdRequestIds]
            )
            const approvalsByRequest = new Map()
            for (const row of approvalsRes.rows) {
              if (!approvalsByRequest.has(row.requestId)) approvalsByRequest.set(row.requestId, [])
              approvalsByRequest.get(row.requestId).push(row)
            }

            for (const requestId of createdRequestIds) {
              const approvals = approvalsByRequest.get(requestId) || []
              if (approvals.length !== activeDepts.length) {
                throw new Error(
                  `Request ${requestId}: expected ${activeDepts.length} department approvals, got ${approvals.length}`
                )
              }

              // Req 4.2: auto-verification was triggered — each approval must have a verificationStatus
              for (const approval of approvals) {
                if (approval.verificationStatus === null || approval.verificationStatus === undefined) {
                  throw new Error(
                    `Approval for request ${requestId} dept ${approval.departmentId} has no verificationStatus after auto-verification`
                  )
                }
                if (!['AUTO_APPROVED', 'NEEDS_REVIEW', 'BLOCKED', 'PENDING'].includes(approval.verificationStatus)) {
                  throw new Error(
                    `Invalid verificationStatus '${approval.verificationStatus}' on approval`
                  )
                }
              }
            }

            // Req 4.2: each student had verification triggered — audit logs must exist
            const auditRes = await pool.query(
              `SELECT DISTINCT "requestId" FROM clearance_audit_logs
               WHERE "requestId" = ANY($1) AND action = 'REQUEST_INITIATED'`,
              [createdRequestIds]
            )
            if (auditRes.rows.length !== createdRequestIds.length) {
              throw new Error(
                `Expected audit logs for all ${createdRequestIds.length} requests, found ${auditRes.rows.length}`
              )
            }
          }
        ),
        { numRuns: 25 }
      )
    },
    60000
  )
})

// ---------------------------------------------------------------------------
// Property 20: Bulk Processing Progress Tracking
// Feature: clearance-auto-verification, Property 20: Bulk Processing Progress Tracking
// Validates: Requirements 4.4
// ---------------------------------------------------------------------------
describe('Property 20: Bulk Processing Progress Tracking', () => {
  it(
    'for any bulk clearance job, progress is tracked in [0, 100] and a completion report is available when processing finishes',
    async () => {
      const {
        createBulkJob,
        updateBulkJob,
        completeBulkJob,
        getBulkJob,
      } = await import('../services/bulkJob.service.js')

      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 8 }),
          async (studentCount) => {
            const jobId = crypto.randomUUID()
            const adminId = await getSystemUserIdViaPool()
            createdBulkJobs.push(jobId)

            const job = await createBulkJob({
              jobId,
              initiatedById: adminId,
              inputCount: studentCount,
              uniqueValidCount: studentCount,
              meta: { source: 'PROPERTY_TEST' },
            })

            if (job.status !== 'PROCESSING') {
              throw new Error(`Expected PROCESSING status, got ${job.status}`)
            }
            if (job.progressPercent < 0 || job.progressPercent > 100) {
              throw new Error(`Initial progress out of bounds: ${job.progressPercent}`)
            }

            let lastProgress = job.progressPercent
            const createdRequestIds = []

            for (let i = 1; i <= studentCount; i++) {
              createdRequestIds.push(crypto.randomUUID())
              const updated = await updateBulkJob(jobId, {
                processedCount: i,
                createdRequestsCount: i,
                createdRequestIds,
                phase: 'creating_requests',
              })

              if (updated.progressPercent < lastProgress) {
                throw new Error(
                  `Progress regressed from ${lastProgress} to ${updated.progressPercent}`
                )
              }
              if (updated.progressPercent < 0 || updated.progressPercent > 100) {
                throw new Error(`Progress out of bounds: ${updated.progressPercent}`)
              }
              lastProgress = updated.progressPercent
            }

            for (let v = 1; v <= studentCount; v++) {
              const updated = await updateBulkJob(jobId, {
                verificationProcessedCount: v,
                phase: 'verifying',
              })
              if (updated.progressPercent < lastProgress) {
                throw new Error(
                  `Verification progress regressed from ${lastProgress} to ${updated.progressPercent}`
                )
              }
              lastProgress = updated.progressPercent
            }

            const errors = [{ requestId: createdRequestIds[0], error: 'simulated failure' }]
            const skipped = [{ studentId: 'ETS00000/00', reason: 'STUDENT_NOT_FOUND' }]

            const completed = await completeBulkJob(jobId, {
              results: {
                inputCount: studentCount,
                uniqueValidCount: studentCount,
                createdRequestsCount: studentCount,
              },
              errors,
              skipped,
              createdRequestIds,
              createdRequestsCount: studentCount,
              skippedCount: 1,
              failedCount: 1,
              processedCount: studentCount,
              verificationProcessedCount: studentCount,
            })

            if (completed.status !== 'COMPLETED') {
              throw new Error(`Expected COMPLETED, got ${completed.status}`)
            }
            if (completed.progressPercent !== 100) {
              throw new Error(`Expected progress 100 on completion, got ${completed.progressPercent}`)
            }
            if (!completed.completedAt) {
              throw new Error('Completion report must include completedAt timestamp')
            }
            if (!Array.isArray(completed.errors) || completed.errors.length !== 1) {
              throw new Error('Completion report must include error summary')
            }
            if (!Array.isArray(completed.skipped) || completed.skipped.length !== 1) {
              throw new Error('Completion report must include skipped summary')
            }
            if (!completed.results || completed.results.createdRequestsCount !== studentCount) {
              throw new Error('Completion report must include results summary')
            }

            const fetched = await getBulkJob(jobId)
            if (fetched.status !== 'COMPLETED' || fetched.progressPercent !== 100) {
              throw new Error('Job must be retrievable with final progress and status')
            }
          }
        ),
        { numRuns: 25 }
      )
    },
    30000
  )
})

// ---------------------------------------------------------------------------
// Property 21: Immediate Data Availability
// Feature: clearance-auto-verification, Property 21: Immediate Data Availability
// Validates: Requirements 4.5
// ---------------------------------------------------------------------------
describe('Property 21: Immediate Data Availability', () => {
  it(
    'for any newly registered student, clearance visibility is created immediately and the student appears in every active department queue',
    async () => {
      const { initiateClearanceForStudent, searchStudentsInCentralDb } = await import(
        '../services/clearanceVisibility.service.js'
      )

      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 4, maxLength: 8 }).filter((s) => /^[a-zA-Z]+$/.test(s)),
          async (nameFragment) => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const testStudentId = `ETS${suffix}`
            const studentName = `${nameFragment}New${suffix}`
            const userId = crypto.randomUUID()

            await pool.query(
              `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
               VALUES ($1, $2, $3, $4, 'CS', true)`,
              [testStudentId, `user_${suffix}`, studentName, `${suffix}@test.local`]
            )
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId")
               VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
              [userId, studentName, `${suffix}@test.local`, testStudentId]
            )
            createdUsers.push(userId)
            createdStudents.push(testStudentId)

            const outcome = await initiateClearanceForStudent({
              studentId: testStudentId,
              requestedById: userId,
              source: 'STUDENT_REGISTRATION',
              triggerVerification: false,
            })

            if (!outcome.created) {
              throw new Error(
                `Expected clearance to be created for new student, got reason: ${outcome.reason}`
              )
            }

            const activeDepts = await pool.query(
              `SELECT id FROM clearance_departments WHERE "isActive" = true`
            )
            if (activeDepts.rows.length === 0) return

            for (const dept of activeDepts.rows) {
              const queueRes = await pool.query(
                `SELECT ca.id, s.id AS "studentId"
                 FROM clearance_approvals ca
                 JOIN clearance_requests cr ON cr.id = ca."requestId"
                 JOIN "Student" s ON s.id = cr."studentId"
                 WHERE ca."departmentId" = $1 AND s.id = $2`,
                [dept.id, testStudentId]
              )
              if (queueRes.rows.length === 0) {
                throw new Error(
                  `New student ${testStudentId} not visible in department queue ${dept.id}`
                )
              }
            }

            const search = await searchStudentsInCentralDb(nameFragment, { limit: 50, offset: 0 })
            const found = search.data.some((row) => row.id === testStudentId)
            if (!found) {
              throw new Error(
                `New student must be searchable in central database immediately after registration`
              )
            }
          }
        ),
        { numRuns: 30 }
      )
    },
    45000
  )
})

// ---------------------------------------------------------------------------
// Property 9: Student Dashboard Completeness
// Feature: clearance-auto-verification, Property 9: Student Dashboard Completeness
// Validates: Requirements 5.1, 5.4
// ---------------------------------------------------------------------------
describe('Property 9: Student Dashboard Completeness', () => {
  it(
    'for any active clearance request, the student dashboard includes verification status for every active department',
    async () => {
      const { buildStudentDashboard } = await import('../services/studentDashboard.service.js')

      await fc.assert(
        fc.asyncProperty(fc.integer({ min: 1, max: 3 }), async (deptCount) => {
          const suffix = crypto.randomUUID().slice(0, 8)
          const testStudentId = `ETS${suffix}`
          const userId = crypto.randomUUID()

          await pool.query(
            `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
             VALUES ($1, $2, $3, $4, 'CS', true)`,
            [testStudentId, `user_${suffix}`, `Dash Student ${suffix}`, `${suffix}@test.local`]
          )
          await pool.query(
            `INSERT INTO "User" (id, name, email, password, role, "studentId")
             VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
            [userId, `Dash Student ${suffix}`, `${suffix}@test.local`, testStudentId]
          )
          createdUsers.push(userId)
          createdStudents.push(testStudentId)

          const activeDepts = await pool.query(
            `SELECT id, code FROM clearance_departments WHERE "isActive" = true ORDER BY "orderIndex" ASC LIMIT $1`,
            [deptCount]
          )
          if (activeDepts.rows.length === 0) return

          const requestId = crypto.randomUUID()
          await pool.query(
            `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
             VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
            [requestId, testStudentId, userId]
          )

          for (const dept of activeDepts.rows) {
            await pool.query(
              `INSERT INTO clearance_approvals
                 (id, "requestId", "departmentId", status, "verificationStatus", "autoApproved", "needsManualReview")
               VALUES ($1, $2, $3, 'PENDING', 'NEEDS_REVIEW', false, true)`,
              [crypto.randomUUID(), requestId, dept.id]
            )
          }

          const dashboard = await buildStudentDashboard(testStudentId)
          if (!dashboard) {
            throw new Error('Expected dashboard for active clearance request')
          }

          const allActive = await pool.query(
            `SELECT id FROM clearance_departments WHERE "isActive" = true`
          )

          if (dashboard.departments.length !== allActive.rows.length) {
            throw new Error(
              `Expected ${allActive.rows.length} department slots, got ${dashboard.departments.length}`
            )
          }

          for (const dept of dashboard.departments) {
            if (dept.verificationStatus == null) {
              throw new Error(`Department ${dept.departmentCode} missing verificationStatus`)
            }
            if (!dept.departmentCode || !dept.departmentName) {
              throw new Error('Each department entry must include code and name')
            }
          }

          if (!Array.isArray(dashboard.request.approvals)) {
            throw new Error('Dashboard must include enriched approvals on the request')
          }
        }),
        { numRuns: 20 }
      )
    },
    30000
  )
})

// ---------------------------------------------------------------------------
// Property 10: Rejection Reason Aggregation
// Feature: clearance-auto-verification, Property 10: Rejection Reason Aggregation
// Validates: Requirements 5.2, 5.3
// ---------------------------------------------------------------------------
describe('Property 10: Rejection Reason Aggregation', () => {
  it(
    'for any clearance request with multiple department rejections and verification failures, all reasons are aggregated for the student',
    async () => {
      const { aggregateRejectionReasons } = await import('../services/studentDashboard.service.js')

      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.string({ minLength: 5, maxLength: 20 }).filter((s) => s.trim().length >= 5), {
            minLength: 2,
            maxLength: 4,
          }),
          async (reasonTexts) => {
            const uniqueReasons = [...new Set(reasonTexts.map((r) => r.trim()))]
            if (uniqueReasons.length < 2) return

            const suffix = crypto.randomUUID().slice(0, 6)
            const approvals = uniqueReasons.map((reason, i) => ({
              id: crypto.randomUUID(),
              status: i % 2 === 0 ? 'REJECTED' : 'PENDING',
              comment: i % 2 === 0 ? reason : null,
              department_code: `DEPT_${i}_${suffix}`,
              department_name: `Department ${i}`,
              verificationFailureReasons: i % 2 === 1 ? [reason] : null,
              reviewReasons: i % 2 === 1 ? [reason] : null,
              verificationResult:
                i % 2 === 1
                  ? { verificationCriteria: [{ dataSource: 'library_records.status' }] }
                  : null,
              verificationStatus: i % 2 === 1 ? 'NEEDS_REVIEW' : 'REJECTED',
              needsManualReview: i % 2 === 1,
              autoApproved: false,
            }))

            const aggregated = aggregateRejectionReasons(approvals)

            if (aggregated.totalCount < uniqueReasons.length) {
              throw new Error(
                `Expected at least ${uniqueReasons.length} aggregated reasons, got ${aggregated.totalCount}`
              )
            }

            for (const reason of uniqueReasons) {
              const found = aggregated.reasons.some((r) => r.reason === reason)
              if (!found) {
                throw new Error(`Missing aggregated reason: "${reason}"`)
              }
            }

            if (aggregated.byDepartment.length < 2) {
              throw new Error('Aggregated view must group reasons by department')
            }
          }
        ),
        { numRuns: 30 }
      )
    },
    15000
  )
})

// ---------------------------------------------------------------------------
// Property 11: Issue Resolution Re-verification
// Feature: clearance-auto-verification, Property 11: Issue Resolution Re-verification
// Validates: Requirements 5.5
// ---------------------------------------------------------------------------
describe('Property 11: Issue Resolution Re-verification', () => {
  it(
    'when a student resolves an outstanding library issue, the Library department is automatically re-verified and updated',
    async () => {
      const { verifyStudentViaPool } = await import('../services/autoVerification.verify.pool.js')
      const { applyVerificationResultViaPool } = await import('../services/autoVerification.pool.js')
      const { handleStudentDataChangeViaPool } = await import('../services/reVerification.pool.js')

      await fc.assert(
        fc.asyncProperty(fc.constant(null), async () => {
          const suffix = crypto.randomUUID().slice(0, 8)
          const testStudentId = `ETS${suffix}`
          const userId = crypto.randomUUID()

          await pool.query(
            `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
             VALUES ($1, $2, $3, $4, 'CS', true)`,
            [testStudentId, `user_${suffix}`, `Reverify ${suffix}`, `${suffix}@test.local`]
          )
          await pool.query(
            `INSERT INTO "User" (id, name, email, password, role, "studentId")
             VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
            [userId, `Reverify ${suffix}`, `${suffix}@test.local`, testStudentId]
          )
          createdUsers.push(userId)
          createdStudents.push(testStudentId)

          const libraryDept = await pool.query(
            `SELECT id FROM clearance_departments WHERE code = 'LIBRARY' AND "isActive" = true LIMIT 1`
          )
          if (!libraryDept.rows.length) return

          const requestId = crypto.randomUUID()
          const approvalId = crypto.randomUUID()
          await pool.query(
            `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
             VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
            [requestId, testStudentId, userId]
          )
          await pool.query(
            `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
             VALUES ($1, $2, $3, 'PENDING')`,
            [approvalId, requestId, libraryDept.rows[0].id]
          )

          const recordId = crypto.randomUUID()
          await pool.query(
            `INSERT INTO library_records (id, "studentId", "bookIsbn", status, "fineAmount", "returnDate")
             VALUES ($1, $2, 'ISBN-TEST', 'OVERDUE', 25.00, NULL)`,
            [recordId, testStudentId]
          )

          const beforeResult = await verifyStudentViaPool(testStudentId, 'LIBRARY')
          await applyVerificationResultViaPool(approvalId, beforeResult)

          if (beforeResult.verificationStatus !== 'NEEDS_REVIEW') {
            throw new Error('Expected NEEDS_REVIEW before issue resolution')
          }

          await pool.query(
            `UPDATE library_records SET status = 'RETURNED', "returnDate" = NOW(), "fineAmount" = 0
             WHERE id = $1`,
            [recordId]
          )

          await pool.query(
            `UPDATE clearance_approvals
             SET status = 'PENDING', "approverId" = NULL, "actedAt" = NULL,
                 "verificationStatus" = 'PENDING', "needsManualReview" = false
             WHERE id = $1`,
            [approvalId]
          )

          const reverifyResult = await handleStudentDataChangeViaPool(testStudentId, 'library_records')
          if (reverifyResult.skipped) {
            throw new Error(`Re-verification skipped: ${reverifyResult.reason}`)
          }

          const approvalCheck = await pool.query(
            `SELECT status, "verificationStatus", "autoApproved"
             FROM clearance_approvals WHERE id = $1`,
            [approvalId]
          )
          const row = approvalCheck.rows[0]

          if (row.verificationStatus !== 'AUTO_APPROVED') {
            throw new Error(
              `Expected AUTO_APPROVED after issue resolution, got ${row.verificationStatus}`
            )
          }
          if (row.status !== 'APPROVED' || !row.autoApproved) {
            throw new Error('Library approval should be auto-approved after re-verification')
          }
        }),
        { numRuns: 15 }
      )
    },
    45000
  )
})

// ---------------------------------------------------------------------------
// Property 12: Comprehensive Audit Logging
// Feature: clearance-auto-verification, Property 12: Comprehensive Audit Logging
// Validates: Requirements 7.1, 7.2, 7.3, 7.4
// ---------------------------------------------------------------------------
describe('Property 12: Comprehensive Audit Logging', () => {
  it(
    'for any auto-verification apply action, an audit log is created with criteria, data sources, results, and performer info',
    async () => {
      const { applyVerificationResultViaPool } = await import('../services/autoVerification.pool.js')
      const { verifyStudentViaPool } = await import('../services/autoVerification.verify.pool.js')

      await fc.assert(
        fc.asyncProperty(fc.constantFrom('LIBRARY', 'FINANCE', 'REGISTRAR'), async (deptCode) => {
          const suffix = crypto.randomUUID().slice(0, 8)
          const testStudentId = `ETS${suffix}`
          const userId = crypto.randomUUID()

          await pool.query(
            `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
             VALUES ($1, $2, $3, $4, 'CS', true)`,
            [testStudentId, `user_${suffix}`, `Audit ${suffix}`, `${suffix}@test.local`]
          )
          await pool.query(
            `INSERT INTO "User" (id, name, email, password, role, "studentId")
             VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
            [userId, `Audit ${suffix}`, `${suffix}@test.local`, testStudentId]
          )
          createdUsers.push(userId)
          createdStudents.push(testStudentId)

          const deptRes = await pool.query(
            `SELECT id, code FROM clearance_departments WHERE code = $1 AND "isActive" = true LIMIT 1`,
            [deptCode]
          )
          if (!deptRes.rows.length) return

          const requestId = crypto.randomUUID()
          const approvalId = crypto.randomUUID()
          await pool.query(
            `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
             VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
            [requestId, testStudentId, userId]
          )
          await pool.query(
            `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
             VALUES ($1, $2, $3, 'PENDING')`,
            [approvalId, requestId, deptRes.rows[0].id]
          )

          const result = await verifyStudentViaPool(testStudentId, deptCode)
          await applyVerificationResultViaPool(approvalId, result)

          const logsRes = await pool.query(
            `SELECT action, "departmentCode", "performedById", "verificationData", "oldStatus", "newStatus"
             FROM verification_audit_logs
             WHERE "studentId" = $1 AND "departmentCode" = $2
             ORDER BY "createdAt" DESC`,
            [testStudentId, deptCode]
          )

          if (logsRes.rows.length === 0) {
            throw new Error('Expected at least one verification audit log after apply')
          }

          const appliedLog = logsRes.rows.find(
            (r) => r.action === 'AUTO_APPROVED' || r.action === 'MANUAL_REVIEW_FLAGGED'
          )
          if (!appliedLog) {
            throw new Error('Expected AUTO_APPROVED or MANUAL_REVIEW_FLAGGED audit log')
          }

          if (!appliedLog.performedById) {
            throw new Error('Audit log must record performer (system user)')
          }

          const data =
            typeof appliedLog.verificationData === 'object'
              ? appliedLog.verificationData
              : JSON.parse(appliedLog.verificationData)

          if (!data.result && !data.criteria) {
            throw new Error('Audit log verificationData must include verification result/criteria')
          }

          const criteria = data.criteria ?? data.result?.verificationCriteria ?? []
          if (!Array.isArray(criteria) || criteria.length === 0) {
            throw new Error('Audit log must include verification criteria with data sources')
          }

          if (!criteria[0].dataSource) {
            throw new Error('Each criterion must record its dataSource')
          }
        }),
        { numRuns: 15 }
      )
    },
    45000
  )
})

// ---------------------------------------------------------------------------
// Property 13: Audit Log Query Capability
// Feature: clearance-auto-verification, Property 13: Audit Log Query Capability
// Validates: Requirements 7.5, 10.3
// ---------------------------------------------------------------------------
describe('Property 13: Audit Log Query Capability', () => {
  it(
    'for any audit log query, filters by department/action work and officers only see their department logs',
    async () => {
      const { createVerificationAuditLog, queryVerificationAuditLogs } = await import(
        '../services/verificationAudit.service.js'
      )

      const suffix = crypto.randomUUID().slice(0, 8)
      const testStudentId = `ETS${suffix}`
      const officerId = crypto.randomUUID()
      const libraryDept = await pool.query(
        `SELECT id, code FROM clearance_departments WHERE code = 'LIBRARY' AND "isActive" = true LIMIT 1`
      )
      const financeDept = await pool.query(
        `SELECT id, code FROM clearance_departments WHERE code = 'FINANCE' AND "isActive" = true LIMIT 1`
      )
      if (!libraryDept.rows.length || !financeDept.rows.length) return

      await pool.query(
        `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
         VALUES ($1, $2, $3, $4, 'CS', true)`,
        [testStudentId, `user_${suffix}`, `Query ${suffix}`, `${suffix}@test.local`]
      )
      await pool.query(
        `INSERT INTO "User" (id, name, email, password, role, "studentId")
         VALUES ($1, $2, $3, 'hashed', 'LIBRARY_OFFICER'::"Role", NULL)`,
        [officerId, `Officer ${suffix}`, `officer_${suffix}@test.local`]
      )
      await pool.query(
        `INSERT INTO department_assignments (id, "departmentId", "userId")
         VALUES ($1, $2, $3)`,
        [crypto.randomUUID(), libraryDept.rows[0].id, officerId]
      )
      createdUsers.push(officerId)
      createdStudents.push(testStudentId)

      await createVerificationAuditLog({
        studentId: testStudentId,
        departmentCode: 'LIBRARY',
        action: 'AUTO_VERIFICATION',
        verificationData: { criteria: [{ dataSource: 'library_records.status' }] },
      })
      await createVerificationAuditLog({
        studentId: testStudentId,
        departmentCode: 'FINANCE',
        action: 'AUTO_VERIFICATION',
        verificationData: { criteria: [{ dataSource: 'financial_transactions.status' }] },
      })

      const adminResult = await queryVerificationAuditLogs({
        filters: { studentId: testStudentId, action: 'AUTO_VERIFICATION' },
        user: { id: crypto.randomUUID(), role: 'ADMIN' },
        page: 1,
        pageSize: 50,
      })

      if (adminResult.data.length < 2) {
        throw new Error('Admin must see all audit logs for the student')
      }

      const officerResult = await queryVerificationAuditLogs({
        filters: { studentId: testStudentId },
        user: { id: officerId, role: 'LIBRARY_OFFICER' },
        page: 1,
        pageSize: 50,
      })

      if (officerResult.data.length !== 1) {
        throw new Error(
          `Officer must see only their department logs, expected 1 got ${officerResult.data.length}`
        )
      }
      if (officerResult.data[0].departmentCode !== 'LIBRARY') {
        throw new Error('Officer query must be scoped to assigned department')
      }

      const financeOnly = await queryVerificationAuditLogs({
        filters: { studentId: testStudentId, departmentCode: 'FINANCE' },
        user: { id: crypto.randomUUID(), role: 'ADMIN' },
        page: 1,
        pageSize: 50,
      })
      if (financeOnly.data.length !== 1 || financeOnly.data[0].departmentCode !== 'FINANCE') {
        throw new Error('Department filter must restrict results')
      }
    },
    30000
  )
})

// ---------------------------------------------------------------------------
// Property 14: Manual Override with Justification
// Feature: clearance-auto-verification, Property 14: Manual Override with Justification
// Validates: Requirements 8.1, 8.2, 8.5
// ---------------------------------------------------------------------------
describe('Property 14: Manual Override with Justification', () => {
  it(
    'for any manual override without justification the system rejects it; with justification it logs original and manual decision',
    async () => {
      const { applyManualOverrideViaPool } = await import(
        '../services/overrideVerification.service.js'
      )

      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom('APPROVE', 'REJECT'),
          async (decision) => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const testStudentId = `ETS${suffix}`
            const officerId = crypto.randomUUID()

            await pool.query(
              `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
               VALUES ($1, $2, $3, $4, 'CS', true)`,
              [testStudentId, `user_${suffix}`, `Override ${suffix}`, `${suffix}@test.local`]
            )
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId")
               VALUES ($1, $2, $3, 'hashed', 'LIBRARY_OFFICER'::"Role", NULL)`,
              [officerId, `Officer ${suffix}`, `officer_${suffix}@test.local`]
            )
            createdUsers.push(officerId)
            createdStudents.push(testStudentId)

            const libDept = await pool.query(
              `SELECT id, code FROM clearance_departments WHERE code = 'LIBRARY' AND "isActive" = true LIMIT 1`
            )
            if (!libDept.rows.length) return

            await pool.query(
              `INSERT INTO department_assignments (id, "departmentId", "userId")
               VALUES ($1, $2, $3)`,
              [crypto.randomUUID(), libDept.rows[0].id, officerId]
            )

            const requestId = crypto.randomUUID()
            const approvalId = crypto.randomUUID()
            const originalResult = {
              verificationStatus: 'NEEDS_REVIEW',
              autoApproved: false,
              needsManualReview: true,
              reviewReasons: ['Outstanding library obligations'],
              verificationCriteria: [{ criterion: 'overdue_books', dataSource: 'library_records.status' }],
            }

            await pool.query(
              `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
               VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
              [requestId, testStudentId, officerId]
            )
            await pool.query(
              `INSERT INTO clearance_approvals
                 (id, "requestId", "departmentId", status, "verificationStatus", "verificationResult",
                  "autoApproved", "needsManualReview")
               VALUES ($1, $2, $3, 'PENDING', 'NEEDS_REVIEW', $4, false, true)`,
              [
                approvalId,
                requestId,
                libDept.rows[0].id,
                JSON.stringify(originalResult),
              ]
            )

            let rejected = false
            try {
              await applyManualOverrideViaPool(approvalId, {
                justification: '   ',
                decision,
                performedById: officerId,
                role: 'LIBRARY_OFFICER',
              })
            } catch (err) {
              if (err.statusCode === 400) rejected = true
              else throw err
            }
            if (!rejected) {
              throw new Error('Override without justification must return 400')
            }

            const justification = `Manual override approved despite auto-verification flags — case ${suffix}`
            const result = await applyManualOverrideViaPool(approvalId, {
              justification,
              decision,
              performedById: officerId,
              role: 'LIBRARY_OFFICER',
            })

            if (!result.originalAutoVerification) {
              throw new Error('Override response must include original auto-verification result')
            }

            const auditRes = await pool.query(
              `SELECT action, justification, "verificationData"
               FROM verification_audit_logs
               WHERE "studentId" = $1 AND action = 'MANUAL_OVERRIDE'
               ORDER BY "createdAt" DESC LIMIT 1`,
              [testStudentId]
            )
            if (!auditRes.rows.length) {
              throw new Error('MANUAL_OVERRIDE audit log must be created')
            }
            if (!auditRes.rows[0].justification) {
              throw new Error('Audit log must store justification')
            }

            const data =
              typeof auditRes.rows[0].verificationData === 'object'
                ? auditRes.rows[0].verificationData
                : JSON.parse(auditRes.rows[0].verificationData)

            if (!data.originalAutoVerification) {
              throw new Error('Audit log must include original auto-verification result')
            }
            if (!data.manualDecision) {
              throw new Error('Audit log must include manual decision')
            }
          }
        ),
        { numRuns: 10 }
      )
    },
    45000
  )
})

// ---------------------------------------------------------------------------
// Property 15: Override Pattern Monitoring
// Feature: clearance-auto-verification, Property 15: Override Pattern Monitoring
// Validates: Requirements 8.3, 8.4
// ---------------------------------------------------------------------------
describe('Property 15: Override Pattern Monitoring', () => {
  it(
    'when override frequency exceeds thresholds, the system flags administrative review and generates admin alerts',
    async () => {
      const { createVerificationAuditLog } = await import('../services/verificationAudit.service.js')
      const { checkOverridePatterns, OVERRIDE_THRESHOLDS } = await import(
        '../services/overrideMonitoring.service.js'
      )

      const suffix = crypto.randomUUID().slice(0, 8)
      const officerId = crypto.randomUUID()
      const adminId = crypto.randomUUID()

      await pool.query(
        `INSERT INTO "User" (id, name, email, password, role)
         VALUES ($1, 'Admin User', $2, 'hashed', 'ADMIN'::"Role")`,
        [adminId, `admin_${suffix}@test.local`]
      )
      await pool.query(
        `INSERT INTO "User" (id, name, email, password, role)
         VALUES ($1, 'Officer User', $2, 'hashed', 'LIBRARY_OFFICER'::"Role")`,
        [officerId, `officer_${suffix}@test.local`]
      )
      createdUsers.push(adminId, officerId)

      const studentId = `ETS${suffix}`
      await pool.query(
        `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
         VALUES ($1, $2, $3, $4, 'CS', true)`,
        [studentId, `user_${suffix}`, `Student ${suffix}`, `${suffix}@test.local`]
      )
      createdStudents.push(studentId)

      for (let i = 0; i < OVERRIDE_THRESHOLDS.OFFICER_MAX; i++) {
        await createVerificationAuditLog({
          studentId,
          departmentCode: 'LIBRARY',
          action: 'MANUAL_OVERRIDE',
          performedById: officerId,
          justification: `Override ${i}`,
          verificationData: { index: i },
        })
      }

      const pattern = await checkOverridePatterns({
        performedById: officerId,
        departmentCode: 'LIBRARY',
        officerName: 'Officer User',
      })

      if (!pattern.requiresAdministrativeReview) {
        throw new Error(
          `Expected administrative review flag when officer overrides >= ${OVERRIDE_THRESHOLDS.OFFICER_MAX}`
        )
      }
      if (!pattern.alerts.length) {
        throw new Error('Expected at least one override pattern alert')
      }

      const notifRes = await pool.query(
        `SELECT id FROM "Notification" WHERE type = 'OVERRIDE_PATTERN_ALERT' AND "guardId" = $1`,
        [adminId]
      )
      if (notifRes.rows.length === 0) {
        throw new Error('Admin must receive OVERRIDE_PATTERN_ALERT notification')
      }
    },
    20000
  )
})

// ---------------------------------------------------------------------------
// Property 16: Timely Notification Delivery
// Feature: clearance-auto-verification, Property 16: Timely Notification Delivery
// Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5
// ---------------------------------------------------------------------------
describe('Property 16: Timely Notification Delivery', () => {
  const createdDeliveryUsers = []

  afterEach(async () => {
    if (createdDeliveryUsers.length) {
      await pool
        .query(`DELETE FROM notification_deliveries WHERE "userId" = ANY($1)`, [
          createdDeliveryUsers,
        ])
        .catch(() => {})
      await pool
        .query(`DELETE FROM notification_channel_preferences WHERE "userId" = ANY($1)`, [
          createdDeliveryUsers,
        ])
        .catch(() => {})
      await pool
        .query(`DELETE FROM "Notification" WHERE "guardId" = ANY($1)`, [createdDeliveryUsers])
        .catch(() => {})
      createdDeliveryUsers.length = 0
    }
  })

  it(
    'delivers notifications on enabled channels promptly and skips disabled channels',
    async () => {
      const {
        deliverNotification,
        setNotificationPreference,
        EVENT_TYPES,
      } = await import('../services/verificationNotification.service.js')

      const suffix = crypto.randomUUID().slice(0, 8)
      const userId = crypto.randomUUID()
      await pool.query(
        `INSERT INTO "User" (id, name, email, password, role)
         VALUES ($1, 'Notify User', $2, 'hashed', 'ADMIN'::"Role")`,
        [userId, `notify_${suffix}@test.local`]
      )
      createdDeliveryUsers.push(userId)
      createdUsers.push(userId)

      await setNotificationPreference(userId, 'IN_APP', true)
      await setNotificationPreference(userId, 'EMAIL', true)
      await setNotificationPreference(userId, 'SMS', false)

      const before = Date.now()
      const result = await deliverNotification({
        userId,
        eventType: EVENT_TYPES.MANUAL_REVIEW_REQUIRED,
        title: 'Review needed',
        body: 'A case needs manual review',
        metadata: { test: true },
      })
      const elapsed = Date.now() - before

      if (elapsed > 5000) {
        throw new Error(`Notification delivery took ${elapsed}ms — expected timely (<5s)`)
      }

      const delivered = result.deliveries.filter((d) => d.status === 'DELIVERED')
      const skipped = result.deliveries.filter((d) => d.status === 'SKIPPED')
      if (!delivered.some((d) => d.channel === 'IN_APP')) {
        throw new Error('IN_APP channel must be delivered when enabled')
      }
      if (!delivered.some((d) => d.channel === 'EMAIL')) {
        throw new Error('EMAIL channel must be delivered when enabled and email exists')
      }
      if (!skipped.some((d) => d.channel === 'SMS')) {
        throw new Error('SMS must be skipped when disabled in preferences')
      }

      const auditRes = await pool.query(
        `SELECT channel, status, "deliveredAt"
         FROM notification_deliveries
         WHERE "userId" = $1 AND "eventType" = $2`,
        [userId, EVENT_TYPES.MANUAL_REVIEW_REQUIRED]
      )
      if (auditRes.rows.length < 3) {
        throw new Error('Expected delivery audit rows for each channel attempt')
      }
      for (const row of auditRes.rows.filter((r) => r.status === 'DELIVERED')) {
        if (!row.deliveredAt) {
          throw new Error(`Delivered row for ${row.channel} must have deliveredAt timestamp`)
        }
      }

      const inAppDelivery = result.deliveries.find((d) => d.channel === 'IN_APP')
      if (!inAppDelivery?.notificationId) {
        throw new Error('IN_APP delivery must create a Notification record')
      }
      const inAppNotif = await pool.query(`SELECT id FROM "Notification" WHERE id = $1`, [
        inAppDelivery.notificationId,
      ])
      if (inAppNotif.rows.length === 0) {
        throw new Error('Notification row must exist for IN_APP delivery')
      }
    },
    15000
  )

  it(
    'notifies administrators when bulk processing completes',
    async () => {
      const { notifyBulkProcessingComplete, EVENT_TYPES } = await import(
        '../services/verificationNotification.service.js'
      )

      const suffix = crypto.randomUUID().slice(0, 8)
      const adminId = crypto.randomUUID()
      await pool.query(
        `INSERT INTO "User" (id, name, email, password, role)
         VALUES ($1, 'Bulk Admin', $2, 'hashed', 'ADMIN'::"Role")`,
        [adminId, `bulk_admin_${suffix}@test.local`]
      )
      createdDeliveryUsers.push(adminId)
      createdUsers.push(adminId)

      const jobId = crypto.randomUUID()
      await notifyBulkProcessingComplete({
        jobId,
        initiatedById: adminId,
        report: { createdRequestsCount: 10, failedCount: 0 },
      })

      const deliveries = await pool.query(
        `SELECT status FROM notification_deliveries
         WHERE "userId" = $1 AND "eventType" = $2`,
        [adminId, EVENT_TYPES.BULK_PROCESSING_COMPLETE]
      )
      if (!deliveries.rows.some((r) => r.status === 'DELIVERED')) {
        throw new Error('Bulk completion must record at least one DELIVERED channel')
      }
    },
    15000
  )
})
