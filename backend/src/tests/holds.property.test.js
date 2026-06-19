/**
 * Property-Based Tests — Exception-Based Clearance Holds
 * Library: fast-check  |  Runner: Vitest
 *
 * Each test is tagged with:
 *   Feature: clearance-management, Property N: <property text>
 */

import { describe, it, afterEach } from 'vitest'
import fc from 'fast-check'
import crypto from 'crypto'
import pool from '../lib/db.js'
import { placeHold } from '../controllers/holds.controller.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function createStudent() {
  const suffix = crypto.randomUUID().slice(0, 8)
  const studentId = `ETS${suffix}`
  await pool.query(
    `INSERT INTO "Student" (id, username, name, email, department, "isActivated")
     VALUES ($1, $2, $3, $4, $5, true)
     ON CONFLICT (id) DO NOTHING`,
    [studentId, `user_${suffix}`, `Test Student ${suffix}`, `${suffix}@test.local`, 'CS']
  )
  const userId = crypto.randomUUID()
  await pool.query(
    `INSERT INTO "User" (id, name, email, password, role, "studentId")
     VALUES ($1, $2, $3, 'hashed', 'STUDENT'::"Role", $4)`,
    [userId, `Test Student ${suffix}`, `${suffix}@test.local`, studentId]
  )
  return { userId, studentId }
}

async function createDepartment(suffix) {
  const id = crypto.randomUUID()
  await pool.query(
    `INSERT INTO clearance_departments (id, code, name, "isActive", "orderIndex")
     VALUES ($1, $2, $3, true, 0)`,
    [id, `DEPT_${suffix}`, `Department ${suffix}`]
  )
  return id
}

async function createOfficer(deptId) {
  const suffix = crypto.randomUUID().slice(0, 8)
  const officerId = crypto.randomUUID()
  await pool.query(
    `INSERT INTO "User" (id, name, email, password, role)
     VALUES ($1, $2, $3, 'hashed', 'ADMIN'::"Role")`,
    [officerId, `Officer ${suffix}`, `officer_${suffix}@test.local`]
  )
  return officerId
}

function makeReqRes({ body = {}, user = {}, params = {} } = {}) {
  const req = { body, user, params, query: {} }
  let statusCode = 200
  let responseBody = null
  const res = {
    status(code) { statusCode = code; return res },
    json(body) { responseBody = body; return res },
    get statusCode() { return statusCode },
    get body() { return responseBody },
  }
  return { req, res }
}

// Per-test cleanup tracking
const createdUsers = []
const createdStudents = []
const createdDepartments = []

afterEach(async () => {
  if (createdStudents.length) {
    await pool.query(`DELETE FROM "Notification" WHERE "studentId" = ANY($1)`, [createdStudents])
    await pool.query(`DELETE FROM clearance_holds WHERE "studentId" = ANY($1)`, [createdStudents])
  }
  if (createdDepartments.length) {
    await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [createdDepartments])
    createdDepartments.length = 0
  }
  if (createdUsers.length) {
    await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [createdUsers])
    createdUsers.length = 0
  }
  if (createdStudents.length) {
    await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [createdStudents])
    createdStudents.length = 0
  }
})

// ---------------------------------------------------------------------------
// Property 4: Place hold requires non-blank reason
// Feature: clearance-management, Property 4: Place hold requires non-blank reason
// Validates: Requirements 3.2
// ---------------------------------------------------------------------------
describe('Property 4: Place hold requires non-blank reason', () => {
  it(
    'for any place-hold request where reason is absent or composed entirely of whitespace, the system returns HTTP 400 and leaves the student hold list unchanged',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate blank reason values: undefined (absent), empty string, or whitespace-only
          fc.oneof(
            fc.constant(undefined),
            fc.constant(''),
            fc.constant(null),
            fc.stringMatching(/^[ \t\n\r]{1,20}$/)
          ),
          // Use various valid hold types and severities to confirm the reason check is the failure cause
          fc.constantFrom('UNRETURNED_BOOK', 'UNPAID_FEE', 'MISSING_DOCUMENT', 'EQUIPMENT_NOT_RETURNED', 'PROPERTY_DAMAGE', 'ACADEMIC_ISSUE', 'OTHER'),
          fc.constantFrom('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'),
          async (badReason, holdType, severity) => {
            const iterUserIds = []
            const iterStudentIds = []
            const iterDeptIds = []

            try {
              const student = await createStudent()
              iterUserIds.push(student.userId)
              iterStudentIds.push(student.studentId)

              const deptSuffix = crypto.randomUUID().slice(0, 6)
              const deptId = await createDepartment(deptSuffix)
              iterDeptIds.push(deptId)

              const officerId = await createOfficer(deptId)
              iterUserIds.push(officerId)

              // Count holds before the call — must remain unchanged after a 400
              const before = await pool.query(
                `SELECT COUNT(*) AS cnt FROM clearance_holds WHERE "studentId" = $1`,
                [student.studentId]
              )
              const holdsBefore = parseInt(before.rows[0].cnt, 10)

              // Build the request body with an invalid (blank/absent) reason
              const body = {
                studentId: student.studentId,
                departmentId: deptId,
                holdType,
                severity,
              }
              if (badReason !== undefined) {
                body.reason = badReason
              }

              const { req, res } = makeReqRes({
                body,
                user: { id: officerId, role: 'ADMIN' },
                params: {},
              })

              await placeHold(req, res)

              if (res.statusCode !== 400) {
                throw new Error(
                  `Expected HTTP 400 for blank/absent reason, got ${res.statusCode}: ${JSON.stringify(res.body)}`
                )
              }

              // The student's hold list must be unchanged
              const after = await pool.query(
                `SELECT COUNT(*) AS cnt FROM clearance_holds WHERE "studentId" = $1`,
                [student.studentId]
              )
              const holdsAfter = parseInt(after.rows[0].cnt, 10)

              if (holdsAfter !== holdsBefore) {
                throw new Error(
                  `Hold list was mutated after 400: had ${holdsBefore} hold(s), now has ${holdsAfter}`
                )
              }
            } finally {
              // Clean up per-iteration resources immediately
              if (iterStudentIds.length) {
                await pool.query(`DELETE FROM "Notification" WHERE "studentId" = ANY($1)`, [iterStudentIds])
                await pool.query(`DELETE FROM clearance_holds WHERE "studentId" = ANY($1)`, [iterStudentIds])
              }
              if (iterDeptIds.length) {
                await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
              }
              if (iterUserIds.length) {
                await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
              }
              if (iterStudentIds.length) {
                await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
              }
            }
          }
        ),
        { numRuns: 100 }
      )
    }
  )
})

// ---------------------------------------------------------------------------
// Unit test: getStudentHolds returns correct response shape
// Validates: Requirements 5.1, 5.2
// ---------------------------------------------------------------------------
import { describe as describeUnit, it as itUnit, expect } from 'vitest'
import { getStudentHolds } from '../controllers/holds.controller.js'

describeUnit('getStudentHolds — response shape (Requirements 5.1, 5.2)', () => {
  itUnit('returns all required top-level fields and per-hold fields for a student with one active hold', async () => {
    const iterUserIds = []
    const iterStudentIds = []
    const iterDeptIds = []

    try {
      const student = await createStudent()
      iterUserIds.push(student.userId)
      iterStudentIds.push(student.studentId)

      const deptSuffix = crypto.randomUUID().slice(0, 6)
      const deptId = await createDepartment(deptSuffix)
      iterDeptIds.push(deptId)

      const officerId = await createOfficer(deptId)
      iterUserIds.push(officerId)

      // Insert a department assignment so placeHold works
      await pool.query(
        `INSERT INTO department_assignments (id, "departmentId", "userId") VALUES ($1, $2, $3)`,
        [crypto.randomUUID(), deptId, officerId]
      )

      // Insert an active hold directly
      const holdId = crypto.randomUUID()
      await pool.query(
        `INSERT INTO clearance_holds
           (id, "studentId", "departmentId", "placedById", "holdType", severity, reason, "isActive")
         VALUES ($1, $2, $3, $4, 'UNRETURNED_BOOK'::"HoldType", 'HIGH'::"HoldSeverity", 'Test reason', true)`,
        [holdId, student.studentId, deptId, officerId]
      )

      // Build a mock request as an ADMIN (no ownership restriction)
      const { req, res } = makeReqRes({
        params: { studentId: student.studentId },
        user: { id: officerId, role: 'ADMIN' },
      })

      await getStudentHolds(req, res)

      expect(res.statusCode).toBe(200)
      const body = res.body

      // Top-level shape (Requirement 5.1)
      expect(body).toHaveProperty('isFullyCleared')
      expect(body).toHaveProperty('activeHoldsCount')
      expect(body).toHaveProperty('status')
      expect(body).toHaveProperty('message')
      expect(body).toHaveProperty('holds')
      expect(Array.isArray(body.holds)).toBe(true)

      // One active hold — status must be CLEARANCE_HOLDS_DETECTED
      expect(body.isFullyCleared).toBe(false)
      expect(body.activeHoldsCount).toBe(1)
      expect(body.status).toBe('CLEARANCE_HOLDS_DETECTED')
      expect(body.message).toBe('Student has unresolved obligations and cannot receive final clearance.')

      // Per-hold fields (Requirement 5.2)
      expect(body.holds.length).toBeGreaterThanOrEqual(1)
      const hold = body.holds[0]
      expect(hold).toHaveProperty('holdType')
      expect(hold).toHaveProperty('severity')
      expect(hold).toHaveProperty('reason')
      expect(hold).toHaveProperty('departmentName')
      expect(hold).toHaveProperty('placedByName')
      expect(hold).toHaveProperty('expectedResolutionDate')
      expect(hold).toHaveProperty('resolvedAt')
      expect(hold).toHaveProperty('resolutionNote')
    } finally {
      if (iterStudentIds.length) {
        await pool.query(`DELETE FROM "Notification" WHERE "studentId" = ANY($1)`, [iterStudentIds])
        await pool.query(`DELETE FROM clearance_holds WHERE "studentId" = ANY($1)`, [iterStudentIds])
      }
      if (iterDeptIds.length) {
        await pool.query(`DELETE FROM department_assignments WHERE "departmentId" = ANY($1)`, [iterDeptIds])
        await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
      }
      if (iterUserIds.length) {
        await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
      }
      if (iterStudentIds.length) {
        await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
      }
    }
  })

  itUnit('returns FULLY_CLEARED and empty activeHoldsCount for a student with no holds', async () => {
    const iterUserIds = []
    const iterStudentIds = []

    try {
      const student = await createStudent()
      iterUserIds.push(student.userId)
      iterStudentIds.push(student.studentId)

      const { req, res } = makeReqRes({
        params: { studentId: student.studentId },
        user: { id: student.userId, role: 'ADMIN' },
      })

      await getStudentHolds(req, res)

      expect(res.statusCode).toBe(200)
      const body = res.body

      expect(body.isFullyCleared).toBe(true)
      expect(body.activeHoldsCount).toBe(0)
      expect(body.status).toBe('FULLY_CLEARED')
      expect(body.message).toBe('Student has no pending obligations.')
      expect(Array.isArray(body.holds)).toBe(true)
      expect(body.holds.length).toBe(0)
    } finally {
      if (iterStudentIds.length) {
        await pool.query(`DELETE FROM clearance_holds WHERE "studentId" = ANY($1)`, [iterStudentIds])
      }
      if (iterUserIds.length) {
        await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
      }
      if (iterStudentIds.length) {
        await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
      }
    }
  })
})
