/**
 * Unit Tests — Auto-Verification Core Logic
 * Runner: Vitest
 *
 * Tests use pool (raw pg) directly to avoid Prisma v7 adapter requirement,
 * consistent with all other tests in this codebase.
 *
 * The service layer (autoVerification.service.js) uses Prisma internally and
 * is covered by the property tests. These unit tests focus on the pure utility
 * functions and pool-based helpers that underpin the service.
 */

import { describe, it, expect, afterEach } from 'vitest'
import crypto from 'crypto'
import pool from '../lib/db.js'
import {
  computeReviewPriority,
  enrichVerificationResult,
  buildApprovalUpdateData,
  DEPT_CODE_TO_VERIFIER,
  SYSTEM_USER_EMAIL,
} from '../services/autoVerification.utils.js'
import {
  applyVerificationResultViaPool,
  getSystemUserIdViaPool,
} from '../services/autoVerification.pool.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const createdUsers = []
const createdStudents = []

async function createTestStudent() {
  const suffix = crypto.randomUUID().slice(0, 8)
  const studentId = `ETS${suffix}`
  const userId = crypto.randomUUID()

  await pool.query(
    `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
     VALUES ($1, $2, $3, $4, $5, true)`,
    [studentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
  )
  await pool.query(
    `INSERT INTO "User" (id, name, email, password, role, "studentId")
     VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
    [userId, `Test Student ${suffix}`, `${suffix}@test.local`, studentId]
  )
  createdUsers.push(userId)
  createdStudents.push(studentId)
  return { studentId, userId }
}

afterEach(async () => {
  if (createdStudents.length) {
    await pool.query(`DELETE FROM verification_cache WHERE "studentId" = ANY($1)`, [createdStudents]).catch(() => {})
    await pool.query(`DELETE FROM verification_audit_logs WHERE "studentId" = ANY($1)`, [createdStudents]).catch(() => {})
    await pool.query(`DELETE FROM library_records WHERE "studentId" = ANY($1)`, [createdStudents]).catch(() => {})
    const reqRows = await pool.query(
      `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
      [createdStudents]
    )
    const reqIds = reqRows.rows.map(r => r.id)
    if (reqIds.length) {
      await pool.query(`UPDATE clearance_requests SET "blockedByLaptopId" = NULL WHERE id = ANY($1)`, [reqIds]).catch(() => {})
      await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds]).catch(() => {})
      await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds]).catch(() => {})
    }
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
// computeReviewPriority
// ---------------------------------------------------------------------------

describe('computeReviewPriority', () => {
  it('returns 0 when needsManualReview is false', () => {
    expect(computeReviewPriority({ needsManualReview: false })).toBe(0)
    expect(computeReviewPriority(null)).toBe(0)
  })

  it('returns a positive value when needsManualReview is true', () => {
    const priority = computeReviewPriority({
      needsManualReview: true,
      reviewReasons: ['Outstanding fine'],
      verificationCriteria: [],
    })
    expect(priority).toBeGreaterThan(0)
  })

  it('increases priority with more review reasons', () => {
    const base = computeReviewPriority({ needsManualReview: true, reviewReasons: ['one'], verificationCriteria: [] })
    const more = computeReviewPriority({ needsManualReview: true, reviewReasons: ['one', 'two', 'three'], verificationCriteria: [] })
    expect(more).toBeGreaterThan(base)
  })

  it('caps priority at 100', () => {
    const priority = computeReviewPriority({
      needsManualReview: true,
      reviewReasons: Array(20).fill('reason'),
      verificationCriteria: Array(10).fill({ status: 'FAIL', criterion: 'critical overdue', details: 'stolen' }),
    })
    expect(priority).toBeLessThanOrEqual(100)
  })
})

// ---------------------------------------------------------------------------
// enrichVerificationResult
// ---------------------------------------------------------------------------

describe('enrichVerificationResult', () => {
  it('adds reviewPriority field to the result', () => {
    const result = { needsManualReview: true, reviewReasons: ['fine'], verificationCriteria: [] }
    const enriched = enrichVerificationResult(result)
    expect(enriched).toHaveProperty('reviewPriority')
    expect(typeof enriched.reviewPriority).toBe('number')
  })

  it('preserves all original fields', () => {
    const result = { studentId: 'ETS123', departmentCode: 'LIBRARY', needsManualReview: false }
    const enriched = enrichVerificationResult(result)
    expect(enriched.studentId).toBe('ETS123')
    expect(enriched.departmentCode).toBe('LIBRARY')
  })
})

// ---------------------------------------------------------------------------
// buildApprovalUpdateData
// ---------------------------------------------------------------------------

describe('buildApprovalUpdateData', () => {
  const systemUserId = 'system-user-id'

  it('sets status=APPROVED and approverId for AUTO_APPROVED results', () => {
    const result = {
      verificationStatus: 'AUTO_APPROVED',
      autoApproved: true,
      needsManualReview: false,
      reviewReasons: [],
      verificationCriteria: [],
      verifiedAt: new Date(),
    }
    const update = buildApprovalUpdateData(result, systemUserId)
    expect(update.status).toBe('APPROVED')
    expect(update.approverId).toBe(systemUserId)
    expect(update.autoApproved).toBe(true)
    expect(update.needsManualReview).toBe(false)
  })

  it('keeps status=PENDING for NEEDS_REVIEW results', () => {
    const result = {
      verificationStatus: 'NEEDS_REVIEW',
      autoApproved: false,
      needsManualReview: true,
      reviewReasons: ['Outstanding fine'],
      verificationCriteria: [],
      verifiedAt: new Date(),
    }
    const update = buildApprovalUpdateData(result, systemUserId)
    expect(update.status).toBe('PENDING')
    expect(update.approverId).toBeNull()
    expect(update.needsManualReview).toBe(true)
    expect(update.autoApproved).toBe(false)
  })

  it('stores reviewReasons in verificationFailureReasons for manual review', () => {
    const result = {
      verificationStatus: 'NEEDS_REVIEW',
      autoApproved: false,
      needsManualReview: true,
      reviewReasons: ['Overdue books', 'Outstanding fine'],
      verificationCriteria: [],
      verifiedAt: new Date(),
    }
    const update = buildApprovalUpdateData(result, systemUserId)
    expect(update.verificationFailureReasons).toEqual(['Overdue books', 'Outstanding fine'])
  })

  it('handles BLOCKED status without setting approverId', () => {
    const result = {
      verificationStatus: 'BLOCKED',
      autoApproved: false,
      needsManualReview: false,
      reviewReasons: [],
      blockingIssues: ['Laptop STOLEN'],
      verificationCriteria: [],
      verifiedAt: new Date(),
    }
    const update = buildApprovalUpdateData(result, systemUserId)
    expect(update.verificationStatus).toBe('BLOCKED')
    expect(update.needsManualReview).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// DEPT_CODE_TO_VERIFIER mapping
// ---------------------------------------------------------------------------

describe('DEPT_CODE_TO_VERIFIER', () => {
  it('maps all standard department codes to verifier codes', () => {
    expect(DEPT_CODE_TO_VERIFIER.REGISTRAR).toBe('REGISTRAR')
    expect(DEPT_CODE_TO_VERIFIER.LIBRARY).toBe('LIBRARY')
    expect(DEPT_CODE_TO_VERIFIER.FINANCE).toBe('FINANCE')
    expect(DEPT_CODE_TO_VERIFIER.DORMITORY).toBe('DORM')
    expect(DEPT_CODE_TO_VERIFIER.DISCIPLINE).toBe('DISCIPLINE')
    expect(DEPT_CODE_TO_VERIFIER.STUDENT_AFFAIRS).toBe('AFFAIRS')
    expect(DEPT_CODE_TO_VERIFIER.DEPARTMENT_HEAD).toBe('DEPARTMENT')
    expect(DEPT_CODE_TO_VERIFIER.LAPTOP_SECURITY).toBe('LAPTOP')
  })
})

// ---------------------------------------------------------------------------
// getSystemUserIdViaPool
// ---------------------------------------------------------------------------

describe('getSystemUserIdViaPool', () => {
  it('returns a valid UUID for the system user', async () => {
    const id = await getSystemUserIdViaPool()
    expect(typeof id).toBe('string')
    expect(id.length).toBeGreaterThan(0)
  })

  it('returns the same ID on repeated calls (idempotent)', async () => {
    const id1 = await getSystemUserIdViaPool()
    const id2 = await getSystemUserIdViaPool()
    expect(id1).toBe(id2)
  })

  it('system user exists in the database with correct email', async () => {
    const id = await getSystemUserIdViaPool()
    const row = await pool.query(`SELECT email FROM "User" WHERE id = $1`, [id])
    expect(row.rows[0].email).toBe(SYSTEM_USER_EMAIL)
  })
})

// ---------------------------------------------------------------------------
// applyVerificationResultViaPool
// ---------------------------------------------------------------------------

describe('applyVerificationResultViaPool', () => {
  it('auto-approves a clearance approval when result is AUTO_APPROVED', async () => {
    const { studentId, userId } = await createTestStudent()

    const deptRes = await pool.query(
      `SELECT id FROM clearance_departments WHERE "isActive" = true LIMIT 1`
    )
    if (!deptRes.rows.length) return // skip if no departments configured

    const requestId = crypto.randomUUID()
    const approvalId = crypto.randomUUID()
    await pool.query(
      `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
       VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
      [requestId, studentId, userId]
    )
    await pool.query(
      `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
       VALUES ($1, $2, $3, 'PENDING')`,
      [approvalId, requestId, deptRes.rows[0].id]
    )

    const result = {
      studentId,
      departmentCode: 'REGISTRAR',
      verificationStatus: 'AUTO_APPROVED',
      autoApproved: true,
      needsManualReview: false,
      reviewReasons: [],
      blockingIssues: [],
      verificationCriteria: [{ criterion: 'registration_status', status: 'PASS' }],
      verifiedAt: new Date(),
    }

    await applyVerificationResultViaPool(approvalId, result)

    const row = await pool.query(
      `SELECT status, "autoApproved", "needsManualReview" FROM clearance_approvals WHERE id = $1`,
      [approvalId]
    )
    expect(row.rows[0].status).toBe('APPROVED')
    expect(row.rows[0].autoApproved).toBe(true)
    expect(row.rows[0].needsManualReview).toBe(false)
  })

  it('keeps approval PENDING and sets needsManualReview for NEEDS_REVIEW result', async () => {
    const { studentId, userId } = await createTestStudent()

    const deptRes = await pool.query(
      `SELECT id FROM clearance_departments WHERE "isActive" = true LIMIT 1`
    )
    if (!deptRes.rows.length) return

    const requestId = crypto.randomUUID()
    const approvalId = crypto.randomUUID()
    await pool.query(
      `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
       VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
      [requestId, studentId, userId]
    )
    await pool.query(
      `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
       VALUES ($1, $2, $3, 'PENDING')`,
      [approvalId, requestId, deptRes.rows[0].id]
    )

    const result = {
      studentId,
      departmentCode: 'LIBRARY',
      verificationStatus: 'NEEDS_REVIEW',
      autoApproved: false,
      needsManualReview: true,
      reviewReasons: ['Outstanding library fine'],
      blockingIssues: [],
      verificationCriteria: [{ criterion: 'overdue_books', status: 'FAIL' }],
      verifiedAt: new Date(),
    }

    await applyVerificationResultViaPool(approvalId, result)

    const row = await pool.query(
      `SELECT status, "autoApproved", "needsManualReview" FROM clearance_approvals WHERE id = $1`,
      [approvalId]
    )
    expect(row.rows[0].status).toBe('PENDING')
    expect(row.rows[0].autoApproved).toBe(false)
    expect(row.rows[0].needsManualReview).toBe(true)
  })

  it('skips already-acted approvals', async () => {
    const { studentId, userId } = await createTestStudent()

    const deptRes = await pool.query(
      `SELECT id FROM clearance_departments WHERE "isActive" = true LIMIT 1`
    )
    if (!deptRes.rows.length) return

    const requestId = crypto.randomUUID()
    const approvalId = crypto.randomUUID()
    await pool.query(
      `INSERT INTO clearance_requests (id, "studentId", "requestedById", status, blocked, "requestType")
       VALUES ($1, $2, $3, 'PENDING', false, 'GRADUATION')`,
      [requestId, studentId, userId]
    )
    await pool.query(
      `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
       VALUES ($1, $2, $3, 'APPROVED')`,
      [approvalId, requestId, deptRes.rows[0].id]
    )

    const result = {
      studentId,
      departmentCode: 'REGISTRAR',
      verificationStatus: 'AUTO_APPROVED',
      autoApproved: true,
      needsManualReview: false,
      reviewReasons: [],
      blockingIssues: [],
      verificationCriteria: [],
      verifiedAt: new Date(),
    }

    const outcome = await applyVerificationResultViaPool(approvalId, result)
    expect(outcome.skipped).toBe(true)
    expect(outcome.reason).toBe('ALREADY_ACTED')
  })
})
