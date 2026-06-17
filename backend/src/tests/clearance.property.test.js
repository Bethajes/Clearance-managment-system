/**
 * Property-Based Tests — Clearance Management
 * Library: fast-check  |  Runner: Vitest
 *
 * Each test is tagged with:
 *   Feature: clearance-management, Property N: <property text>
 */

import { describe, it, afterEach } from 'vitest'
import fc from 'fast-check'
import crypto from 'crypto'
import pool from '../lib/db.js'
import { initiateRequest, getStatus, approveRequest, rejectRequest, resetRequest } from '../controllers/clearance.controller.js'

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

async function createDepartment(code, name, orderIndex = 0) {
  const id = crypto.randomUUID()
  await pool.query(
    `INSERT INTO clearance_departments (id, code, name, "isActive", "orderIndex")
     VALUES ($1, $2, $3, true, $4)`,
    [id, code, name, orderIndex]
  )
  return { id, code, name }
}

async function createInactiveDepartment(code, name) {
  const id = crypto.randomUUID()
  await pool.query(
    `INSERT INTO clearance_departments (id, code, name, "isActive", "orderIndex")
     VALUES ($1, $2, $3, false, 99)`,
    [id, code, name]
  )
  return { id, code, name }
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

// Cleanup tracking
const createdUsers = []
const createdStudents = []
const createdDepartments = []

async function makeStudent() {
  const s = await createStudent()
  createdUsers.push(s.userId)
  createdStudents.push(s.studentId)
  return s
}

async function makeDepartment(code, name, orderIndex) {
  const d = await createDepartment(code, name, orderIndex)
  createdDepartments.push(d.id)
  return d
}

async function makeInactiveDepartment(code, name) {
  const d = await createInactiveDepartment(code, name)
  createdDepartments.push(d.id)
  return d
}

afterEach(async () => {
  // Clean up clearance data first (FK order)
  if (createdStudents.length) {
    const studentRows = await pool.query(
      `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
      [createdStudents]
    )
    const requestIds = studentRows.rows.map(r => r.id)
    if (requestIds.length) {
      await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [requestIds])
      await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [requestIds])
      await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [requestIds])
    }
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
// Property 2: No duplicate active requests per requestType
// Feature: clearance-management, Property 2: No duplicate active requests per requestType
// Validates: Requirements 1.2
// ---------------------------------------------------------------------------
describe('Property 2: No duplicate active requests per requestType', () => {
  it(
    'for any student with an active (PENDING or PARTIALLY_CLEARED) request of a given requestType, a second initiation with the same requestType returns HTTP 409 and leaves the DB unchanged',
    async () => {
      // Deactivate pre-existing active departments so we control the set
      const preExisting = await pool.query(
        `UPDATE clearance_departments SET "isActive" = false WHERE "isActive" = true RETURNING id`
      )
      const preExistingIds = preExisting.rows.map(r => r.id)

      try {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom('GRADUATION', 'WITHDRAWAL', 'TRANSFER'),
            fc.constantFrom('PENDING', 'PARTIALLY_CLEARED'),
            async (requestType, existingStatus) => {
              const iterDeptIds = []
              const iterUserIds = []
              const iterStudentIds = []

              try {
                const student = await makeStudent()
                iterUserIds.push(student.userId)
                iterStudentIds.push(student.studentId)

                // Need at least one active department so the first request can be created
                const suffix = crypto.randomUUID().slice(0, 6)
                const dept = await makeDepartment(`DEPT_${suffix}`, `Department ${suffix}`, 0)
                iterDeptIds.push(dept.id)

                // Insert an existing active request directly in the DB
                const existingRequestId = crypto.randomUUID()
                await pool.query(
                  `INSERT INTO clearance_requests
                     (id, "studentId", "requestedById", status, blocked, "requestType")
                   VALUES ($1, $2, $3, $4::"ClearanceStatus", false, $5)`,
                  [existingRequestId, student.studentId, student.userId, existingStatus, requestType]
                )

                // Count approvals before the duplicate attempt
                const beforeCount = await pool.query(
                  `SELECT COUNT(*) FROM clearance_requests WHERE "studentId" = $1`,
                  [student.studentId]
                )
                const countBefore = parseInt(beforeCount.rows[0].count, 10)

                // Attempt to initiate a second request with the same requestType
                const { req, res } = makeReqRes({
                  body: { requestType },
                  user: { id: student.userId, role: 'STUDENT' },
                })

                await initiateRequest(req, res)

                if (res.statusCode !== 409) {
                  throw new Error(
                    `Expected HTTP 409 for duplicate active request, got ${res.statusCode}: ${JSON.stringify(res.body)}`
                  )
                }

                // DB must be unchanged — still exactly the same number of requests
                const afterCount = await pool.query(
                  `SELECT COUNT(*) FROM clearance_requests WHERE "studentId" = $1`,
                  [student.studentId]
                )
                const countAfter = parseInt(afterCount.rows[0].count, 10)

                if (countAfter !== countBefore) {
                  throw new Error(
                    `DB was mutated: had ${countBefore} request(s) before, now has ${countAfter}`
                  )
                }
              } finally {
                // Clean up this iteration
                if (iterStudentIds.length) {
                  const reqRows = await pool.query(
                    `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
                    [iterStudentIds]
                  )
                  const reqIds = reqRows.rows.map(r => r.id)
                  if (reqIds.length) {
                    await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [reqIds])
                    await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds])
                    await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds])
                  }
                }
                if (iterDeptIds.length) {
                  await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
                  for (const id of iterDeptIds) {
                    const idx = createdDepartments.indexOf(id)
                    if (idx !== -1) createdDepartments.splice(idx, 1)
                  }
                }
                if (iterUserIds.length) {
                  await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
                  for (const id of iterUserIds) {
                    const idx = createdUsers.indexOf(id)
                    if (idx !== -1) createdUsers.splice(idx, 1)
                  }
                }
                if (iterStudentIds.length) {
                  await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
                  for (const id of iterStudentIds) {
                    const idx = createdStudents.indexOf(id)
                    if (idx !== -1) createdStudents.splice(idx, 1)
                  }
                }
              }
            }
          ),
          { numRuns: 30 }
        )
      } finally {
        if (preExistingIds.length) {
          await pool.query(
            `UPDATE clearance_departments SET "isActive" = true WHERE id = ANY($1)`,
            [preExistingIds]
          )
        }
      }
    }
  )
})

// ---------------------------------------------------------------------------
// Property 3: 24-hour cooldown after rejection
// Feature: clearance-management, Property 3: 24-hour cooldown after rejection
// Validates: Requirements 1.3
// ---------------------------------------------------------------------------
describe('Property 3: 24-hour cooldown after rejection', () => {
  it(
    'for any student whose most recent request of a given requestType was REJECTED within the last 24 hours, initiateRequest returns HTTP 429',
    async () => {
      // Deactivate pre-existing active departments so we control the set
      const preExisting = await pool.query(
        `UPDATE clearance_departments SET "isActive" = false WHERE "isActive" = true RETURNING id`
      )
      const preExistingIds = preExisting.rows.map(r => r.id)

      try {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom('GRADUATION', 'WITHDRAWAL', 'TRANSFER'),
            // Hours since rejection: 0 to just under 24 (within cooldown window)
            fc.float({ min: 0, max: Math.fround(23.9), noNaN: true }),
            async (requestType, hoursSinceRejection) => {
              const iterDeptIds = []
              const iterUserIds = []
              const iterStudentIds = []

              try {
                const student = await makeStudent()
                iterUserIds.push(student.userId)
                iterStudentIds.push(student.studentId)

                // Need at least one active department
                const suffix = crypto.randomUUID().slice(0, 6)
                const dept = await makeDepartment(`DEPT_${suffix}`, `Department ${suffix}`, 0)
                iterDeptIds.push(dept.id)

                // Insert a REJECTED request with requestedAt set to within the cooldown window
                const rejectedAt = new Date(Date.now() - hoursSinceRejection * 60 * 60 * 1000)
                const existingRequestId = crypto.randomUUID()
                await pool.query(
                  `INSERT INTO clearance_requests
                     (id, "studentId", "requestedById", status, blocked, "requestType", "requestedAt")
                   VALUES ($1, $2, $3, 'REJECTED'::"ClearanceStatus", false, $4, $5)`,
                  [existingRequestId, student.studentId, student.userId, requestType, rejectedAt]
                )

                // Attempt to initiate a new request of the same requestType
                const { req, res } = makeReqRes({
                  body: { requestType },
                  user: { id: student.userId, role: 'STUDENT' },
                })

                await initiateRequest(req, res)

                if (res.statusCode !== 429) {
                  throw new Error(
                    `Expected HTTP 429 for cooldown (${hoursSinceRejection.toFixed(2)}h since rejection), got ${res.statusCode}: ${JSON.stringify(res.body)}`
                  )
                }

                // Response must include remainingHours
                if (typeof res.body.remainingHours !== 'number' || res.body.remainingHours <= 0) {
                  throw new Error(
                    `Expected positive remainingHours in 429 response, got: ${JSON.stringify(res.body)}`
                  )
                }

                // DB must be unchanged — no new request created
                const afterCount = await pool.query(
                  `SELECT COUNT(*) FROM clearance_requests WHERE "studentId" = $1`,
                  [student.studentId]
                )
                const count = parseInt(afterCount.rows[0].count, 10)
                if (count !== 1) {
                  throw new Error(
                    `DB was mutated: expected 1 request (the original REJECTED one), found ${count}`
                  )
                }
              } finally {
                if (iterStudentIds.length) {
                  const reqRows = await pool.query(
                    `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
                    [iterStudentIds]
                  )
                  const reqIds = reqRows.rows.map(r => r.id)
                  if (reqIds.length) {
                    await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [reqIds])
                    await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds])
                    await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds])
                  }
                }
                if (iterDeptIds.length) {
                  await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
                  for (const id of iterDeptIds) {
                    const idx = createdDepartments.indexOf(id)
                    if (idx !== -1) createdDepartments.splice(idx, 1)
                  }
                }
                if (iterUserIds.length) {
                  await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
                  for (const id of iterUserIds) {
                    const idx = createdUsers.indexOf(id)
                    if (idx !== -1) createdUsers.splice(idx, 1)
                  }
                }
                if (iterStudentIds.length) {
                  await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
                  for (const id of iterStudentIds) {
                    const idx = createdStudents.indexOf(id)
                    if (idx !== -1) createdStudents.splice(idx, 1)
                  }
                }
              }
            }
          ),
          { numRuns: 30 }
        )
      } finally {
        if (preExistingIds.length) {
          await pool.query(
            `UPDATE clearance_departments SET "isActive" = true WHERE id = ANY($1)`,
            [preExistingIds]
          )
        }
      }
    }
  )
})

// ---------------------------------------------------------------------------
// Property 4: Laptop block propagation
// Feature: clearance-management, Property 4: Laptop block propagation
// Validates: Requirements 1.4
// ---------------------------------------------------------------------------
describe('Property 4: Laptop block propagation', () => {
  it(
    'for any student who owns at least one LOST or STOLEN laptop, initiateRequest produces a ClearanceRequest with blocked=true and a non-null blockedByLaptopId',
    async () => {
      // Deactivate pre-existing active departments so we control the set
      const preExisting = await pool.query(
        `UPDATE clearance_departments SET "isActive" = false WHERE "isActive" = true RETURNING id`
      )
      const preExistingIds = preExisting.rows.map(r => r.id)

      try {
        await fc.assert(
          fc.asyncProperty(
            // The security status that should trigger a block
            fc.constantFrom('LOST', 'STOLEN'),
            // Whether the student also has an OK laptop (should not affect the block)
            fc.boolean(),
            async (blockingStatus, hasOkLaptop) => {
              const iterDeptIds = []
              const iterUserIds = []
              const iterStudentIds = []
              const iterLaptopIds = []

              try {
                const student = await makeStudent()
                iterUserIds.push(student.userId)
                iterStudentIds.push(student.studentId)

                // Create one active department so the request can be created
                const suffix = crypto.randomUUID().slice(0, 6)
                const dept = await makeDepartment(`DEPT_${suffix}`, `Department ${suffix}`, 0)
                iterDeptIds.push(dept.id)

                // Insert the blocking laptop (LOST or STOLEN) owned by this user
                const blockingLaptopId = crypto.randomUUID()
                await pool.query(
                  `INSERT INTO "Laptop" (id, "serialNumber", brand, model, "ownerId", "securityStatus")
                   VALUES ($1, $2, 'TestBrand', 'TestModel', $3, $4::"LaptopSecurityStatus")`,
                  [blockingLaptopId, `SN-${blockingLaptopId.slice(0, 8)}`, student.userId, blockingStatus]
                )
                iterLaptopIds.push(blockingLaptopId)

                // Optionally insert an OK laptop — should not prevent the block
                if (hasOkLaptop) {
                  const okLaptopId = crypto.randomUUID()
                  await pool.query(
                    `INSERT INTO "Laptop" (id, "serialNumber", brand, model, "ownerId", "securityStatus")
                     VALUES ($1, $2, 'TestBrand', 'TestModel', $3, 'OK'::"LaptopSecurityStatus")`,
                    [okLaptopId, `SN-${okLaptopId.slice(0, 8)}`, student.userId]
                  )
                  iterLaptopIds.push(okLaptopId)
                }

                const { req, res } = makeReqRes({
                  body: { requestType: 'GRADUATION' },
                  user: { id: student.userId, role: 'STUDENT' },
                })

                await initiateRequest(req, res)

                if (res.statusCode !== 201) {
                  throw new Error(
                    `Expected 201, got ${res.statusCode}: ${JSON.stringify(res.body)}`
                  )
                }

                const returnedRequest = res.body.request
                if (returnedRequest.blocked !== true) {
                  throw new Error(
                    `Expected blocked=true for student with ${blockingStatus} laptop, got blocked=${returnedRequest.blocked}`
                  )
                }
                if (!returnedRequest.blockedByLaptopId) {
                  throw new Error(
                    `Expected non-null blockedByLaptopId for student with ${blockingStatus} laptop, got ${returnedRequest.blockedByLaptopId}`
                  )
                }

                // Verify in DB as well
                const dbRequest = await pool.query(
                  `SELECT blocked, "blockedByLaptopId" FROM clearance_requests WHERE id = $1`,
                  [returnedRequest.id]
                )
                if (!dbRequest.rows[0].blocked) {
                  throw new Error(`DB record has blocked=false, expected true`)
                }
                if (!dbRequest.rows[0].blockedByLaptopId) {
                  throw new Error(`DB record has null blockedByLaptopId, expected a laptop id`)
                }
              } finally {
                // Clean up laptops first (FK: clearance_requests references Laptop)
                if (iterStudentIds.length) {
                  const reqRows = await pool.query(
                    `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
                    [iterStudentIds]
                  )
                  const reqIds = reqRows.rows.map(r => r.id)
                  if (reqIds.length) {
                    await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [reqIds])
                    await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds])
                    // Null out blockedByLaptopId before deleting laptops
                    await pool.query(
                      `UPDATE clearance_requests SET "blockedByLaptopId" = NULL WHERE id = ANY($1)`,
                      [reqIds]
                    )
                    await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds])
                  }
                }
                if (iterLaptopIds.length) {
                  await pool.query(`DELETE FROM "Laptop" WHERE id = ANY($1)`, [iterLaptopIds])
                }
                if (iterDeptIds.length) {
                  await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
                  for (const id of iterDeptIds) {
                    const idx = createdDepartments.indexOf(id)
                    if (idx !== -1) createdDepartments.splice(idx, 1)
                  }
                }
                if (iterUserIds.length) {
                  await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
                  for (const id of iterUserIds) {
                    const idx = createdUsers.indexOf(id)
                    if (idx !== -1) createdUsers.splice(idx, 1)
                  }
                }
                if (iterStudentIds.length) {
                  await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
                  for (const id of iterStudentIds) {
                    const idx = createdStudents.indexOf(id)
                    if (idx !== -1) createdStudents.splice(idx, 1)
                  }
                }
              }
            }
          ),
          { numRuns: 30 }
        )
      } finally {
        if (preExistingIds.length) {
          await pool.query(
            `UPDATE clearance_departments SET "isActive" = true WHERE id = ANY($1)`,
            [preExistingIds]
          )
        }
      }
    }
  )
})

// ---------------------------------------------------------------------------
// Property 1: Initiation creates one approval per active department
// Feature: clearance-management, Property 1: Initiation creates one approval per active department
// Validates: Requirements 1.1
// ---------------------------------------------------------------------------
describe('Property 1: Initiation creates one approval per active department', () => {
  it(
    'for any student and any set of active departments (1–6), initiateRequest creates exactly one ClearanceApproval per active department',
    async () => {
      // Deactivate any pre-existing active departments so the test controls the full set
      const preExisting = await pool.query(
        `UPDATE clearance_departments SET "isActive" = false WHERE "isActive" = true RETURNING id`
      )
      const preExistingIds = preExisting.rows.map(r => r.id)

      try {
        await fc.assert(
          fc.asyncProperty(
            // Number of active departments to create: 1 to 6
            fc.integer({ min: 1, max: 6 }),
            // Whether to also create an inactive department (should NOT get an approval)
            fc.boolean(),
            async (numActiveDepts, includeInactive) => {
              // Track per-iteration resources for cleanup within the property
              const iterDeptIds = []
              const iterUserIds = []
              const iterStudentIds = []

              try {
                const student = await makeStudent()
                iterUserIds.push(student.userId)
                iterStudentIds.push(student.studentId)

                // Create the active departments
                const activeDepts = []
                for (let i = 0; i < numActiveDepts; i++) {
                  const suffix = crypto.randomUUID().slice(0, 6)
                  const dept = await makeDepartment(`DEPT_${suffix}`, `Department ${suffix}`, i)
                  activeDepts.push(dept)
                  iterDeptIds.push(dept.id)
                }

                // Optionally create an inactive department — should NOT produce an approval
                if (includeInactive) {
                  const suffix = crypto.randomUUID().slice(0, 6)
                  const inactiveDept = await makeInactiveDepartment(`INACTIVE_${suffix}`, `Inactive ${suffix}`)
                  iterDeptIds.push(inactiveDept.id)
                }

                const { req, res } = makeReqRes({
                  body: { requestType: 'GRADUATION' },
                  user: { id: student.userId, role: 'STUDENT' },
                })

                await initiateRequest(req, res)

                if (res.statusCode !== 201) {
                  throw new Error(
                    `Expected 201, got ${res.statusCode}: ${JSON.stringify(res.body)}`
                  )
                }

                const returnedApprovals = res.body.request.approvals
                if (!Array.isArray(returnedApprovals)) {
                  throw new Error('Expected approvals to be an array in the response')
                }

                // Must have exactly one approval per active department
                if (returnedApprovals.length !== numActiveDepts) {
                  throw new Error(
                    `Expected ${numActiveDepts} approvals (one per active dept), got ${returnedApprovals.length}`
                  )
                }

                // Verify in DB as well
                const requestId = res.body.request.id
                const dbApprovals = await pool.query(
                  `SELECT * FROM clearance_approvals WHERE "requestId" = $1`,
                  [requestId]
                )
                if (dbApprovals.rows.length !== numActiveDepts) {
                  throw new Error(
                    `DB has ${dbApprovals.rows.length} approvals, expected ${numActiveDepts}`
                  )
                }

                // Every active department must have exactly one approval
                const activeDeptIds = new Set(activeDepts.map(d => d.id))
                for (const row of dbApprovals.rows) {
                  if (!activeDeptIds.has(row.departmentId)) {
                    throw new Error(
                      `Approval created for non-active department id=${row.departmentId}`
                    )
                  }
                  if (row.status !== 'PENDING') {
                    throw new Error(
                      `Expected approval status PENDING, got ${row.status} for dept ${row.departmentId}`
                    )
                  }
                }

                // Each active dept appears exactly once
                const approvedDeptIds = dbApprovals.rows.map(r => r.departmentId)
                const uniqueApprovedDeptIds = new Set(approvedDeptIds)
                if (uniqueApprovedDeptIds.size !== numActiveDepts) {
                  throw new Error(
                    `Duplicate approvals detected: ${approvedDeptIds.length} rows but only ${uniqueApprovedDeptIds.size} unique departments`
                  )
                }
              } finally {
                // Clean up this iteration's data immediately so the next iteration starts clean
                if (iterStudentIds.length) {
                  const reqRows = await pool.query(
                    `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
                    [iterStudentIds]
                  )
                  const reqIds = reqRows.rows.map(r => r.id)
                  if (reqIds.length) {
                    await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [reqIds])
                    await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds])
                    await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds])
                  }
                }
                if (iterDeptIds.length) {
                  await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
                  // Remove from outer tracking to avoid double-delete in afterEach
                  for (const id of iterDeptIds) {
                    const idx = createdDepartments.indexOf(id)
                    if (idx !== -1) createdDepartments.splice(idx, 1)
                  }
                }
                if (iterUserIds.length) {
                  await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
                  for (const id of iterUserIds) {
                    const idx = createdUsers.indexOf(id)
                    if (idx !== -1) createdUsers.splice(idx, 1)
                  }
                }
                if (iterStudentIds.length) {
                  await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
                  for (const id of iterStudentIds) {
                    const idx = createdStudents.indexOf(id)
                    if (idx !== -1) createdStudents.splice(idx, 1)
                  }
                }
              }
            }
          ),
          { numRuns: 30 }
        )
      } finally {
        // Restore pre-existing departments to their original active state
        if (preExistingIds.length) {
          await pool.query(
            `UPDATE clearance_departments SET "isActive" = true WHERE id = ANY($1)`,
            [preExistingIds]
          )
        }
      }
    }
  )
})

// ---------------------------------------------------------------------------
// Property 9: progressPercentage bounds
// Feature: clearance-management, Property 9: progressPercentage bounds
// Validates: Requirements 2.1
// ---------------------------------------------------------------------------
describe('Property 9: progressPercentage bounds', () => {
  it(
    'for any ClearanceRequest, the computed progressPercentage is an integer in [0, 100]',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          // Number of approvals: 1–6
          fc.integer({ min: 1, max: 6 }),
          // How many of those approvals are APPROVED or SKIPPED (0 to numApprovals)
          fc.integer({ min: 0, max: 6 }),
          async (numApprovals, numActed) => {
            // Clamp numActed to numApprovals
            const approvedCount = Math.min(numActed, numApprovals)

            const iterUserIds = []
            const iterStudentIds = []
            const iterDeptIds = []

            try {
              const student = await makeStudent()
              iterUserIds.push(student.userId)
              iterStudentIds.push(student.studentId)

              // Create departments for each approval slot
              const deptIds = []
              for (let i = 0; i < numApprovals; i++) {
                const suffix = crypto.randomUUID().slice(0, 6)
                const dept = await makeDepartment(`DEPT_${suffix}`, `Department ${suffix}`, i)
                deptIds.push(dept.id)
                iterDeptIds.push(dept.id)
              }

              // Insert a clearance request directly
              const requestId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO clearance_requests
                   (id, "studentId", "requestedById", status, blocked, "requestType")
                 VALUES ($1, $2, $3, 'PENDING'::"ClearanceStatus", false, 'GRADUATION')`,
                [requestId, student.studentId, student.userId]
              )

              // Insert approvals: first approvedCount are APPROVED, rest are PENDING
              for (let i = 0; i < numApprovals; i++) {
                const approvalId = crypto.randomUUID()
                const status = i < approvedCount ? 'APPROVED' : 'PENDING'
                await pool.query(
                  `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
                   VALUES ($1, $2, $3, $4::"DepartmentApprovalStatus")`,
                  [approvalId, requestId, deptIds[i], status]
                )
              }

              // Call getStatus and check progressPercentage
              const { req, res } = makeReqRes({
                params: { studentId: student.studentId },
                user: { id: student.userId, role: 'STUDENT' },
              })

              await getStatus(req, res)

              if (res.statusCode !== 200) {
                throw new Error(
                  `Expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`
                )
              }

              const pct = res.body.request.progressPercentage

              if (!Number.isInteger(pct)) {
                throw new Error(
                  `progressPercentage is not an integer: ${pct} (type: ${typeof pct})`
                )
              }
              if (pct < 0 || pct > 100) {
                throw new Error(
                  `progressPercentage out of bounds: ${pct} (expected 0–100)`
                )
              }
            } finally {
              if (iterStudentIds.length) {
                const reqRows = await pool.query(
                  `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
                  [iterStudentIds]
                )
                const reqIds = reqRows.rows.map(r => r.id)
                if (reqIds.length) {
                  await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds])
                }
              }
              if (iterDeptIds.length) {
                await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
                for (const id of iterDeptIds) {
                  const idx = createdDepartments.indexOf(id)
                  if (idx !== -1) createdDepartments.splice(idx, 1)
                }
              }
              if (iterUserIds.length) {
                await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
                for (const id of iterUserIds) {
                  const idx = createdUsers.indexOf(id)
                  if (idx !== -1) createdUsers.splice(idx, 1)
                }
              }
              if (iterStudentIds.length) {
                await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
                for (const id of iterStudentIds) {
                  const idx = createdStudents.indexOf(id)
                  if (idx !== -1) createdStudents.splice(idx, 1)
                }
              }
            }
          }
        ),
        { numRuns: 50 }
      )
    }
  )
})

// ---------------------------------------------------------------------------
// Property 5: Approval status transition to CLEARED
// Feature: clearance-management, Property 5: Approval status transition to CLEARED
// Validates: Requirements 4.2
// ---------------------------------------------------------------------------
describe('Property 5: Approval status transition to CLEARED', () => {
  it(
    'for any ClearanceRequest where every approval is APPROVED or SKIPPED after all approve actions, the request status should be CLEARED',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          // Number of departments/approvals: 1–4 (kept small to avoid slow tests)
          fc.integer({ min: 1, max: 4 }),
          // For each approval slot: true = approve via controller, false = pre-set to SKIPPED
          // At least one must be true (approved via controller) to satisfy "after an approve action"
          fc.array(fc.boolean(), { minLength: 1, maxLength: 4 }),
          async (numDepts, approveFlags) => {
            // Clamp approveFlags to numDepts length
            let flags = approveFlags.slice(0, numDepts)
            // Pad with true if flags is shorter than numDepts
            while (flags.length < numDepts) flags.push(true)
            // Ensure at least one approval goes through the controller (property requires "after an approve action")
            if (!flags.some(f => f)) flags[0] = true

            const iterUserIds = []
            const iterStudentIds = []
            const iterDeptIds = []
            const iterNotifIds = []

            try {
              const student = await makeStudent()
              iterUserIds.push(student.userId)
              iterStudentIds.push(student.studentId)

              // Create an officer user who will perform approvals
              const officerSuffix = crypto.randomUUID().slice(0, 8)
              const officerId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO "User" (id, name, email, password, role)
                 VALUES ($1, $2, $3, 'hashed', 'ADMIN'::"Role")`,
                [officerId, `Officer ${officerSuffix}`, `officer_${officerSuffix}@test.local`]
              )
              iterUserIds.push(officerId)

              // Create departments
              const deptIds = []
              for (let i = 0; i < numDepts; i++) {
                const suffix = crypto.randomUUID().slice(0, 6)
                const dept = await makeDepartment(`DEPT_${suffix}`, `Department ${suffix}`, i)
                deptIds.push(dept.id)
                iterDeptIds.push(dept.id)
              }

              // Insert a clearance request directly
              const requestId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO clearance_requests
                   (id, "studentId", "requestedById", status, blocked, "requestType")
                 VALUES ($1, $2, $3, 'PENDING'::"ClearanceStatus", false, 'GRADUATION')`,
                [requestId, student.studentId, student.userId]
              )

              // Insert approvals: slots marked false start as SKIPPED, others start PENDING
              const approvalIds = []
              for (let i = 0; i < numDepts; i++) {
                const approvalId = crypto.randomUUID()
                const initialStatus = flags[i] ? 'PENDING' : 'SKIPPED'
                await pool.query(
                  `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
                   VALUES ($1, $2, $3, $4::"DepartmentApprovalStatus")`,
                  [approvalId, requestId, deptIds[i], initialStatus]
                )
                approvalIds.push({ approvalId, shouldApprove: flags[i] })
              }

              // Call approveRequest for each PENDING approval (officer is ADMIN so no assignment needed)
              for (const { approvalId, shouldApprove } of approvalIds) {
                if (!shouldApprove) continue

                const { req, res } = makeReqRes({
                  params: { approvalId },
                  user: { id: officerId, role: 'ADMIN' },
                  body: {},
                })

                await approveRequest(req, res)

                if (res.statusCode !== 200) {
                  throw new Error(
                    `approveRequest returned ${res.statusCode} for approvalId=${approvalId}: ${JSON.stringify(res.body)}`
                  )
                }
              }

              // After all approvals, the request status must be CLEARED
              const dbRequest = await pool.query(
                `SELECT status FROM clearance_requests WHERE id = $1`,
                [requestId]
              )
              const finalStatus = dbRequest.rows[0]?.status
              if (finalStatus !== 'CLEARED') {
                throw new Error(
                  `Expected ClearanceRequest status CLEARED after all approvals, got ${finalStatus}`
                )
              }
            } finally {
              // Clean up notifications first (FK on clearance_requests)
              if (iterStudentIds.length) {
                const reqRows = await pool.query(
                  `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
                  [iterStudentIds]
                )
                const reqIds = reqRows.rows.map(r => r.id)
                if (reqIds.length) {
                  await pool.query(`DELETE FROM "Notification" WHERE "clearanceRequestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds])
                }
              }
              if (iterDeptIds.length) {
                await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
                for (const id of iterDeptIds) {
                  const idx = createdDepartments.indexOf(id)
                  if (idx !== -1) createdDepartments.splice(idx, 1)
                }
              }
              if (iterUserIds.length) {
                await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
                for (const id of iterUserIds) {
                  const idx = createdUsers.indexOf(id)
                  if (idx !== -1) createdUsers.splice(idx, 1)
                }
              }
              if (iterStudentIds.length) {
                await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
                for (const id of iterStudentIds) {
                  const idx = createdStudents.indexOf(id)
                  if (idx !== -1) createdStudents.splice(idx, 1)
                }
              }
            }
          }
        ),
        { numRuns: 50 }
      )
    }
  )
})

// ---------------------------------------------------------------------------
// Property 6: Approval status transition to PARTIALLY_CLEARED
// Feature: clearance-management, Property 6: Approval status transition to PARTIALLY_CLEARED
// Validates: Requirements 4.3
// ---------------------------------------------------------------------------
describe('Property 6: Approval status transition to PARTIALLY_CLEARED', () => {
  it(
    'for any ClearanceRequest where at least one approval is APPROVED and at least one remains PENDING after an approve action, the request status should be PARTIALLY_CLEARED',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          // Total number of departments: 2–4 (need at least 2 so one can be approved and one stays PENDING)
          fc.integer({ min: 2, max: 4 }),
          // Index of the single approval to approve via the controller (0-based)
          fc.integer({ min: 0, max: 3 }),
          async (numDepts, approveIndex) => {
            // Clamp approveIndex to valid range
            const targetIndex = approveIndex % numDepts

            const iterUserIds = []
            const iterStudentIds = []
            const iterDeptIds = []

            try {
              const student = await makeStudent()
              iterUserIds.push(student.userId)
              iterStudentIds.push(student.studentId)

              // Create an officer (ADMIN so no assignment needed)
              const officerSuffix = crypto.randomUUID().slice(0, 8)
              const officerId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO "User" (id, name, email, password, role)
                 VALUES ($1, $2, $3, 'hashed', 'ADMIN'::"Role")`,
                [officerId, `Officer ${officerSuffix}`, `officer_${officerSuffix}@test.local`]
              )
              iterUserIds.push(officerId)

              // Create departments — all start PENDING
              const deptIds = []
              for (let i = 0; i < numDepts; i++) {
                const suffix = crypto.randomUUID().slice(0, 6)
                const dept = await makeDepartment(`DEPT_${suffix}`, `Department ${suffix}`, i)
                deptIds.push(dept.id)
                iterDeptIds.push(dept.id)
              }

              // Insert a clearance request
              const requestId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO clearance_requests
                   (id, "studentId", "requestedById", status, blocked, "requestType")
                 VALUES ($1, $2, $3, 'PENDING'::"ClearanceStatus", false, 'GRADUATION')`,
                [requestId, student.studentId, student.userId]
              )

              // Insert one PENDING approval per department
              const approvalIds = []
              for (let i = 0; i < numDepts; i++) {
                const approvalId = crypto.randomUUID()
                await pool.query(
                  `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
                   VALUES ($1, $2, $3, 'PENDING'::"DepartmentApprovalStatus")`,
                  [approvalId, requestId, deptIds[i]]
                )
                approvalIds.push(approvalId)
              }

              // Approve exactly one approval — the rest remain PENDING
              const { req, res } = makeReqRes({
                params: { approvalId: approvalIds[targetIndex] },
                user: { id: officerId, role: 'ADMIN' },
                body: {},
              })

              await approveRequest(req, res)

              if (res.statusCode !== 200) {
                throw new Error(
                  `approveRequest returned ${res.statusCode}: ${JSON.stringify(res.body)}`
                )
              }

              // The request must now be PARTIALLY_CLEARED (one approved, rest still PENDING)
              const dbRequest = await pool.query(
                `SELECT status FROM clearance_requests WHERE id = $1`,
                [requestId]
              )
              const finalStatus = dbRequest.rows[0]?.status
              if (finalStatus !== 'PARTIALLY_CLEARED') {
                throw new Error(
                  `Expected ClearanceRequest status PARTIALLY_CLEARED after one approval with ${numDepts - 1} still PENDING, got ${finalStatus}`
                )
              }
            } finally {
              if (iterStudentIds.length) {
                const reqRows = await pool.query(
                  `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
                  [iterStudentIds]
                )
                const reqIds = reqRows.rows.map(r => r.id)
                if (reqIds.length) {
                  await pool.query(`DELETE FROM "Notification" WHERE "clearanceRequestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds])
                }
              }
              if (iterDeptIds.length) {
                await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
                for (const id of iterDeptIds) {
                  const idx = createdDepartments.indexOf(id)
                  if (idx !== -1) createdDepartments.splice(idx, 1)
                }
              }
              if (iterUserIds.length) {
                await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
                for (const id of iterUserIds) {
                  const idx = createdUsers.indexOf(id)
                  if (idx !== -1) createdUsers.splice(idx, 1)
                }
              }
              if (iterStudentIds.length) {
                await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
                for (const id of iterStudentIds) {
                  const idx = createdStudents.indexOf(id)
                  if (idx !== -1) createdStudents.splice(idx, 1)
                }
              }
            }
          }
        ),
        { numRuns: 50 }
      )
    }
  )
})

// ---------------------------------------------------------------------------
// Property 8: Idempotent guard on already-acted approvals
// Feature: clearance-management, Property 8: Idempotent guard on already-acted approvals
// Validates: Requirements 4.6, 5.6
// ---------------------------------------------------------------------------
describe('Property 8: Idempotent guard on already-acted approvals', () => {
  it(
    'for any ClearanceApproval already in APPROVED or REJECTED state, calling approveRequest returns HTTP 409 and leaves the record unchanged',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          // The pre-existing status of the approval
          fc.constantFrom('APPROVED', 'REJECTED'),
          async (existingStatus) => {
            const iterUserIds = []
            const iterStudentIds = []
            const iterDeptIds = []

            try {
              const student = await makeStudent()
              iterUserIds.push(student.userId)
              iterStudentIds.push(student.studentId)

              // Create an officer (ADMIN so no assignment check needed)
              const officerSuffix = crypto.randomUUID().slice(0, 8)
              const officerId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO "User" (id, name, email, password, role)
                 VALUES ($1, $2, $3, 'hashed', 'ADMIN'::"Role")`,
                [officerId, `Officer ${officerSuffix}`, `officer_${officerSuffix}@test.local`]
              )
              iterUserIds.push(officerId)

              // Create one department
              const suffix = crypto.randomUUID().slice(0, 6)
              const dept = await makeDepartment(`DEPT_${suffix}`, `Department ${suffix}`, 0)
              iterDeptIds.push(dept.id)

              // Insert a clearance request
              const requestId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO clearance_requests
                   (id, "studentId", "requestedById", status, blocked, "requestType")
                 VALUES ($1, $2, $3, 'PENDING'::"ClearanceStatus", false, 'GRADUATION')`,
                [requestId, student.studentId, student.userId]
              )

              // Insert an approval already in the acted-upon state
              const approvalId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status, "approverId", "actedAt")
                 VALUES ($1, $2, $3, $4::"DepartmentApprovalStatus", $5, NOW())`,
                [approvalId, requestId, dept.id, existingStatus, officerId]
              )

              // Snapshot the approval record before the call
              const before = await pool.query(
                `SELECT status, "approverId", "actedAt" FROM clearance_approvals WHERE id = $1`,
                [approvalId]
              )
              const snapshotStatus = before.rows[0].status
              const snapshotApprover = before.rows[0].approverId

              // Call approveRequest — must return 409
              const { req, res } = makeReqRes({
                params: { approvalId },
                user: { id: officerId, role: 'ADMIN' },
                body: {},
              })

              await approveRequest(req, res)

              if (res.statusCode !== 409) {
                throw new Error(
                  `Expected HTTP 409 for already-${existingStatus} approval, got ${res.statusCode}: ${JSON.stringify(res.body)}`
                )
              }

              // The record must be unchanged
              const after = await pool.query(
                `SELECT status, "approverId" FROM clearance_approvals WHERE id = $1`,
                [approvalId]
              )
              if (after.rows[0].status !== snapshotStatus) {
                throw new Error(
                  `Approval status changed after 409: was ${snapshotStatus}, now ${after.rows[0].status}`
                )
              }
              if (after.rows[0].approverId !== snapshotApprover) {
                throw new Error(
                  `Approval approverId changed after 409: was ${snapshotApprover}, now ${after.rows[0].approverId}`
                )
              }
            } finally {
              if (iterStudentIds.length) {
                const reqRows = await pool.query(
                  `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
                  [iterStudentIds]
                )
                const reqIds = reqRows.rows.map(r => r.id)
                if (reqIds.length) {
                  await pool.query(`DELETE FROM "Notification" WHERE "clearanceRequestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds])
                }
              }
              if (iterDeptIds.length) {
                await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
                for (const id of iterDeptIds) {
                  const idx = createdDepartments.indexOf(id)
                  if (idx !== -1) createdDepartments.splice(idx, 1)
                }
              }
              if (iterUserIds.length) {
                await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
                for (const id of iterUserIds) {
                  const idx = createdUsers.indexOf(id)
                  if (idx !== -1) createdUsers.splice(idx, 1)
                }
              }
              if (iterStudentIds.length) {
                await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
                for (const id of iterStudentIds) {
                  const idx = createdStudents.indexOf(id)
                  if (idx !== -1) createdStudents.splice(idx, 1)
                }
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
// Property 7: Rejection requires non-blank comment
// Feature: clearance-management, Property 7: Rejection requires non-blank comment
// Validates: Requirements 5.2
// ---------------------------------------------------------------------------
describe('Property 7: Rejection requires non-blank comment', () => {
  it(
    'for any rejection request where the comment is absent or composed entirely of whitespace, rejectRequest returns HTTP 400 and leaves the ClearanceApproval unchanged',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          // Generate whitespace-only strings (spaces, tabs, newlines) or undefined (absent)
          fc.oneof(
            fc.constant(undefined),
            fc.constant(''),
            fc.stringMatching(/^[ \t\n\r]{1,20}$/)
          ),
          async (badComment) => {
            const iterUserIds = []
            const iterStudentIds = []
            const iterDeptIds = []

            try {
              const student = await makeStudent()
              iterUserIds.push(student.userId)
              iterStudentIds.push(student.studentId)

              // Create an officer (ADMIN so no assignment check needed)
              const officerSuffix = crypto.randomUUID().slice(0, 8)
              const officerId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO "User" (id, name, email, password, role)
                 VALUES ($1, $2, $3, 'hashed', 'ADMIN'::"Role")`,
                [officerId, `Officer ${officerSuffix}`, `officer_${officerSuffix}@test.local`]
              )
              iterUserIds.push(officerId)

              // Create one department
              const suffix = crypto.randomUUID().slice(0, 6)
              const dept = await makeDepartment(`DEPT_${suffix}`, `Department ${suffix}`, 0)
              iterDeptIds.push(dept.id)

              // Insert a clearance request
              const requestId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO clearance_requests
                   (id, "studentId", "requestedById", status, blocked, "requestType")
                 VALUES ($1, $2, $3, 'PENDING'::"ClearanceStatus", false, 'GRADUATION')`,
                [requestId, student.studentId, student.userId]
              )

              // Insert a PENDING approval
              const approvalId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
                 VALUES ($1, $2, $3, 'PENDING'::"DepartmentApprovalStatus")`,
                [approvalId, requestId, dept.id]
              )

              // Snapshot the approval before the call
              const before = await pool.query(
                `SELECT status, "approverId", "actedAt", comment FROM clearance_approvals WHERE id = $1`,
                [approvalId]
              )
              const snapshotStatus = before.rows[0].status
              const snapshotApprover = before.rows[0].approverId
              const snapshotActedAt = before.rows[0].actedAt
              const snapshotComment = before.rows[0].comment

              // Call rejectRequest with a blank/absent comment
              const body = badComment === undefined ? {} : { comment: badComment }
              const { req, res } = makeReqRes({
                params: { approvalId },
                user: { id: officerId, role: 'ADMIN' },
                body,
              })

              await rejectRequest(req, res)

              if (res.statusCode !== 400) {
                throw new Error(
                  `Expected HTTP 400 for blank/absent comment, got ${res.statusCode}: ${JSON.stringify(res.body)}`
                )
              }

              // The approval record must be completely unchanged
              const after = await pool.query(
                `SELECT status, "approverId", "actedAt", comment FROM clearance_approvals WHERE id = $1`,
                [approvalId]
              )
              const row = after.rows[0]

              if (row.status !== snapshotStatus) {
                throw new Error(
                  `Approval status changed after 400: was ${snapshotStatus}, now ${row.status}`
                )
              }
              if (row.approverId !== snapshotApprover) {
                throw new Error(
                  `Approval approverId changed after 400: was ${snapshotApprover}, now ${row.approverId}`
                )
              }
              if (String(row.actedAt) !== String(snapshotActedAt)) {
                throw new Error(
                  `Approval actedAt changed after 400: was ${snapshotActedAt}, now ${row.actedAt}`
                )
              }
              if (row.comment !== snapshotComment) {
                throw new Error(
                  `Approval comment changed after 400: was ${snapshotComment}, now ${row.comment}`
                )
              }
            } finally {
              if (iterStudentIds.length) {
                const reqRows = await pool.query(
                  `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
                  [iterStudentIds]
                )
                const reqIds = reqRows.rows.map(r => r.id)
                if (reqIds.length) {
                  await pool.query(`DELETE FROM "Notification" WHERE "clearanceRequestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds])
                }
              }
              if (iterDeptIds.length) {
                await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
                for (const id of iterDeptIds) {
                  const idx = createdDepartments.indexOf(id)
                  if (idx !== -1) createdDepartments.splice(idx, 1)
                }
              }
              if (iterUserIds.length) {
                await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
                for (const id of iterUserIds) {
                  const idx = createdUsers.indexOf(id)
                  if (idx !== -1) createdUsers.splice(idx, 1)
                }
              }
              if (iterStudentIds.length) {
                await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
                for (const id of iterStudentIds) {
                  const idx = createdStudents.indexOf(id)
                  if (idx !== -1) createdStudents.splice(idx, 1)
                }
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
// Property 10: Reset restores rejected approvals to PENDING
// Feature: clearance-management, Property 10: Reset restores rejected approvals to PENDING
// Validates: Requirements 6.1
// ---------------------------------------------------------------------------
describe('Property 10: Reset restores rejected approvals to PENDING', () => {
  it(
    'for any REJECTED ClearanceRequest, resetRequest sets all REJECTED approvals back to PENDING and updates the request status to PENDING or PARTIALLY_CLEARED (never REJECTED)',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          // Total number of departments: 1–4
          fc.integer({ min: 1, max: 4 }),
          // How many of those approvals were APPROVED before the rejection (0 to numDepts-1)
          fc.integer({ min: 0, max: 3 }),
          async (numDepts, numPreviouslyApproved) => {
            // Clamp so we always have at least one REJECTED approval
            const approvedCount = Math.min(numPreviouslyApproved, numDepts - 1)

            const iterUserIds = []
            const iterStudentIds = []
            const iterDeptIds = []

            try {
              const student = await makeStudent()
              iterUserIds.push(student.userId)
              iterStudentIds.push(student.studentId)

              // Create an admin user who will perform the reset
              const adminSuffix = crypto.randomUUID().slice(0, 8)
              const adminId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO "User" (id, name, email, password, role)
                 VALUES ($1, $2, $3, 'hashed', 'ADMIN'::"Role")`,
                [adminId, `Admin ${adminSuffix}`, `admin_${adminSuffix}@test.local`]
              )
              iterUserIds.push(adminId)

              // Create departments
              const deptIds = []
              for (let i = 0; i < numDepts; i++) {
                const suffix = crypto.randomUUID().slice(0, 6)
                const dept = await makeDepartment(`DEPT_${suffix}`, `Department ${suffix}`, i)
                deptIds.push(dept.id)
                iterDeptIds.push(dept.id)
              }

              // Insert a REJECTED clearance request
              const requestId = crypto.randomUUID()
              await pool.query(
                `INSERT INTO clearance_requests
                   (id, "studentId", "requestedById", status, blocked, "requestType")
                 VALUES ($1, $2, $3, 'REJECTED'::"ClearanceStatus", false, 'GRADUATION')`,
                [requestId, student.studentId, student.userId]
              )

              // Insert approvals: first approvedCount are APPROVED, rest are REJECTED
              const approvalIds = []
              for (let i = 0; i < numDepts; i++) {
                const approvalId = crypto.randomUUID()
                const status = i < approvedCount ? 'APPROVED' : 'REJECTED'
                await pool.query(
                  `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
                   VALUES ($1, $2, $3, $4::"DepartmentApprovalStatus")`,
                  [approvalId, requestId, deptIds[i], status]
                )
                approvalIds.push({ approvalId, wasApproved: i < approvedCount })
              }

              // Call resetRequest as admin
              const { req, res } = makeReqRes({
                params: { requestId },
                user: { id: adminId, role: 'ADMIN' },
                body: {},
              })

              await resetRequest(req, res)

              if (res.statusCode !== 200) {
                throw new Error(
                  `Expected 200 from resetRequest, got ${res.statusCode}: ${JSON.stringify(res.body)}`
                )
              }

              // All previously REJECTED approvals must now be PENDING
              const dbApprovals = await pool.query(
                `SELECT id, status FROM clearance_approvals WHERE "requestId" = $1`,
                [requestId]
              )
              for (const row of dbApprovals.rows) {
                if (row.status === 'REJECTED') {
                  throw new Error(
                    `Approval ${row.id} is still REJECTED after reset — expected PENDING`
                  )
                }
              }

              // The request status must be PENDING or PARTIALLY_CLEARED — never REJECTED
              const dbRequest = await pool.query(
                `SELECT status FROM clearance_requests WHERE id = $1`,
                [requestId]
              )
              const finalStatus = dbRequest.rows[0]?.status
              if (finalStatus === 'REJECTED') {
                throw new Error(
                  `ClearanceRequest status is still REJECTED after reset — expected PENDING or PARTIALLY_CLEARED`
                )
              }
              if (finalStatus !== 'PENDING' && finalStatus !== 'PARTIALLY_CLEARED') {
                throw new Error(
                  `Unexpected ClearanceRequest status after reset: ${finalStatus}`
                )
              }

              // If there were previously APPROVED approvals, status must be PARTIALLY_CLEARED
              if (approvedCount > 0 && finalStatus !== 'PARTIALLY_CLEARED') {
                throw new Error(
                  `Expected PARTIALLY_CLEARED (${approvedCount} approvals were already APPROVED), got ${finalStatus}`
                )
              }

              // If no approvals were previously APPROVED, status must be PENDING
              if (approvedCount === 0 && finalStatus !== 'PENDING') {
                throw new Error(
                  `Expected PENDING (no approvals were previously APPROVED), got ${finalStatus}`
                )
              }
            } finally {
              if (iterStudentIds.length) {
                const reqRows = await pool.query(
                  `SELECT id FROM clearance_requests WHERE "studentId" = ANY($1)`,
                  [iterStudentIds]
                )
                const reqIds = reqRows.rows.map(r => r.id)
                if (reqIds.length) {
                  await pool.query(`DELETE FROM "Notification" WHERE "clearanceRequestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_audit_logs WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_approvals WHERE "requestId" = ANY($1)`, [reqIds])
                  await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [reqIds])
                }
              }
              if (iterDeptIds.length) {
                await pool.query(`DELETE FROM clearance_departments WHERE id = ANY($1)`, [iterDeptIds])
                for (const id of iterDeptIds) {
                  const idx = createdDepartments.indexOf(id)
                  if (idx !== -1) createdDepartments.splice(idx, 1)
                }
              }
              if (iterUserIds.length) {
                await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [iterUserIds])
                for (const id of iterUserIds) {
                  const idx = createdUsers.indexOf(id)
                  if (idx !== -1) createdUsers.splice(idx, 1)
                }
              }
              if (iterStudentIds.length) {
                await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [iterStudentIds])
                for (const id of iterStudentIds) {
                  const idx = createdStudents.indexOf(id)
                  if (idx !== -1) createdStudents.splice(idx, 1)
                }
              }
            }
          }
        ),
        { numRuns: 50 }
      )
    }
  )
})
