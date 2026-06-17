/**
 * Property-Based Tests — Clearance Certificate Service
 * Library: fast-check  |  Runner: Vitest
 *
 * Each test is tagged with:
 *   Feature: clearance-certificate, Property N: <property text>
 */

import { describe, it, expect, afterEach } from 'vitest'
import fc from 'fast-check'
import crypto from 'crypto'
import pool from '../lib/db.js'
import { buildCertificateData, formatDate } from '../services/certificate.utils.js'
import { certificateService } from '../services/certificate.service.js'
import { getCertificate } from '../controllers/clearance.controller.js'

// Arbitrary for non-empty, non-whitespace-only strings
const nonEmptyString = fc.string({ minLength: 1 }).filter(s => s.trim().length > 0)

// ---------------------------------------------------------------------------
// Property 1: buildCertificateData completeness
// Feature: clearance-certificate, Property 1: For any valid combination of
// student name, student ID, department, and completion date, buildCertificateData
// returns an object where all required fields are present and non-empty strings.
// Validates: Requirements 1.1, 3.3, 5.1, 5.3
// ---------------------------------------------------------------------------
describe('Property 1: buildCertificateData completeness', () => {
  it(
    'for any valid student name, student ID, department, and completion date, all required fields are present and non-empty strings',
    () => {
      fc.assert(
        fc.property(
          nonEmptyString,   // studentName
          nonEmptyString,   // studentId
          nonEmptyString,   // department
          fc.date(),        // completionDate
          (studentName, studentId, department, completionDate) => {
            const result = buildCertificateData({
              studentName,
              studentId,
              department,
              completionDate,
            })

            const requiredFields = [
              'studentName',
              'studentId',
              'department',
              'completionDate',
              'title',
              'universityName',
            ]

            for (const field of requiredFields) {
              if (typeof result[field] !== 'string' || result[field].trim().length === 0) {
                throw new Error(
                  `Field "${field}" must be a non-empty string, got: ${JSON.stringify(result[field])}`
                )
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
// Property 2: Completion date formatting
// Feature: clearance-certificate, Property 2: For any valid JavaScript Date
// object passed as completionDate, the completionDate field in the returned
// data object should be a string matching the pattern "D(D) MMMM YYYY" —
// a 1-or-2-digit day, a full month name, and a 4-digit year.
// Validates: Requirements 3.4, 5.2
// ---------------------------------------------------------------------------

const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

// Regex: 1-or-2-digit day, space, full month name, space, 4-digit year
const DATE_FORMAT_REGEX = /^\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/

// Realistic date range for clearance certificates (years 2000–2100)
const realisticDate = fc.date({
  noInvalidDate: true,
  min: new Date('2000-01-01T00:00:00.000Z'),
  max: new Date('2100-12-31T23:59:59.999Z'),
})

describe('Property 2: Completion date formatting', () => {
  it(
    'for any valid Date, completionDate field matches "DD MMMM YYYY" pattern with correct day, month name, and year',
    () => {
      fc.assert(
        fc.property(
          realisticDate,
          (completionDate) => {
            const formatted = formatDate(completionDate)

            // Must match the overall pattern
            expect(formatted).toMatch(DATE_FORMAT_REGEX)

            // Day must equal the actual day of the date
            const parts = formatted.split(' ')
            const day = parseInt(parts[0], 10)
            const monthName = parts[1]
            const year = parseInt(parts[2], 10)

            expect(day).toBe(completionDate.getDate())
            expect(monthName).toBe(FULL_MONTH_NAMES[completionDate.getMonth()])
            expect(year).toBe(completionDate.getFullYear())
          }
        ),
        { numRuns: 100 }
      )
    }
  )

  it(
    'buildCertificateData completionDate field also matches the format for any valid Date',
    () => {
      const nonEmptyString = fc.string({ minLength: 1 }).filter(s => s.trim().length > 0)
      fc.assert(
        fc.property(
          nonEmptyString,
          nonEmptyString,
          nonEmptyString,
          realisticDate,
          (studentName, studentId, department, completionDate) => {
            const result = buildCertificateData({ studentName, studentId, department, completionDate })
            expect(result.completionDate).toMatch(DATE_FORMAT_REGEX)
          }
        ),
        { numRuns: 100 }
      )
    }
  )
})

// ---------------------------------------------------------------------------
// Property 3: Idempotence of certificate generation
// Feature: clearance-certificate, Property 3: For any ClearanceRequest that
// already has a non-null certificateUrl, calling generateCertificate should
// return the existing URL unchanged and not overwrite the file on disk.
// Validates: Requirements 1.5
// ---------------------------------------------------------------------------

// Track created DB rows for cleanup
const createdStudentIds = []
const createdRequestIds = []

afterEach(async () => {
  if (createdRequestIds.length) {
    await pool.query(
      `DELETE FROM clearance_requests WHERE id = ANY($1)`,
      [createdRequestIds]
    )
    createdRequestIds.length = 0
  }
  if (createdStudentIds.length) {
    await pool.query(
      `DELETE FROM "Student" WHERE id = ANY($1)`,
      [createdStudentIds]
    )
    createdStudentIds.length = 0
  }
})

describe('Property 3: Idempotence of certificate generation', () => {
  it(
    'for any ClearanceRequest already having a certificateUrl, generateCertificate returns the existing URL without changing it',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          // non-empty strings for student fields
          fc.string({ minLength: 1 }).filter(s => s.trim().length > 0), // studentName
          fc.string({ minLength: 1 }).filter(s => s.trim().length > 0), // department
          fc.date({ noInvalidDate: true }),                              // completionDate
          async (studentName, department, completionDate) => {
            // Use a UUID-based student ID to avoid conflicts
            const suffix = crypto.randomUUID().slice(0, 8)
            const studentId = `ETS${suffix}`
            const requestId = crypto.randomUUID()
            const existingUrl = `/uploads/certificates/${requestId}.pdf`

            // Insert a minimal Student record
            await pool.query(
              `INSERT INTO "Student" (id, username, name, department, "isActivated")
               VALUES ($1, $2, $3, $4, true)
               ON CONFLICT (id) DO NOTHING`,
              [studentId, `user_${suffix}`, studentName.slice(0, 50), department.slice(0, 50)]
            )
            createdStudentIds.push(studentId)

            // Insert a ClearanceRequest with a pre-set certificateUrl
            await pool.query(
              `INSERT INTO clearance_requests (id, "studentId", status, blocked, "requestType", "certificateUrl")
               VALUES ($1, $2, 'CLEARED'::"ClearanceStatus", false, 'GRADUATION', $3)`,
              [requestId, studentId, existingUrl]
            )
            createdRequestIds.push(requestId)

            // Call generateCertificate — should detect existing URL and return it immediately
            const returnedUrl = await certificateService.generateCertificate({
              requestId,
              studentName,
              studentId,
              department,
              completionDate,
            })

            // The returned URL must equal the pre-existing one
            expect(returnedUrl).toBe(existingUrl)

            // The DB record must still have the same certificateUrl (not null, not changed)
            const { rows } = await pool.query(
              `SELECT "certificateUrl" FROM clearance_requests WHERE id = $1`,
              [requestId]
            )
            expect(rows[0].certificateUrl).toBe(existingUrl)
          }
        ),
        { numRuns: 100 }
      )
    }
  )
})

// ---------------------------------------------------------------------------
// Property 4: 404 for unavailable certificates
// Feature: clearance-certificate, Property 4: For any ClearanceRequest whose
// status is not CLEARED or whose certificateUrl is null, a GET request to
// /api/clearance/certificate/:requestId should return HTTP 404.
// Validates: Requirements 2.2
// ---------------------------------------------------------------------------

// Helper to build a minimal req/res pair for controller testing
function makeReqRes({ params = {}, user = {} } = {}) {
  const req = { params, user, body: {}, query: {} }
  let statusCode = 200
  let responseBody = null
  const res = {
    status(code) { statusCode = code; return res },
    json(body) { responseBody = body; return res },
    download(_filePath, _name, cb) { if (cb) cb(null) },
    get statusCode() { return statusCode },
    get body() { return responseBody },
  }
  return { req, res }
}

// Non-CLEARED statuses that should always yield 404
const NON_CLEARED_STATUSES = ['PENDING', 'PARTIALLY_CLEARED', 'BLOCKED', 'REJECTED']

const createdStudentIds4 = []
const createdRequestIds4 = []

afterEach(async () => {
  if (createdRequestIds4.length) {
    await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [createdRequestIds4])
    createdRequestIds4.length = 0
  }
  if (createdStudentIds4.length) {
    await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [createdStudentIds4])
    createdStudentIds4.length = 0
  }
})

describe('Property 4: 404 for unavailable certificates', () => {
  it(
    'returns 404 when the ClearanceRequest does not exist',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.uuid(),
          async (nonExistentId) => {
            const { req, res } = makeReqRes({
              params: { requestId: nonExistentId },
              user: { id: crypto.randomUUID(), role: 'ADMIN' },
            })

            await getCertificate(req, res)

            expect(res.statusCode).toBe(404)
          }
        ),
        { numRuns: 20 }
      )
    }
  )

  it(
    'returns 404 for any non-CLEARED status with null certificateUrl',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...NON_CLEARED_STATUSES),
          async (status) => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const studentId = `ETS${suffix}`
            const requestId = crypto.randomUUID()

            await pool.query(
              `INSERT INTO "Student" (id, username, name, department, "isActivated")
               VALUES ($1, $2, $3, $4, true)
               ON CONFLICT (id) DO NOTHING`,
              [studentId, `user_${suffix}`, `Student ${suffix}`, 'CS']
            )
            createdStudentIds4.push(studentId)

            await pool.query(
              `INSERT INTO clearance_requests (id, "studentId", status, blocked, "requestType")
               VALUES ($1, $2, $3::"ClearanceStatus", false, 'GRADUATION')`,
              [requestId, studentId, status]
            )
            createdRequestIds4.push(requestId)

            const { req, res } = makeReqRes({
              params: { requestId },
              user: { id: crypto.randomUUID(), role: 'ADMIN' },
            })

            await getCertificate(req, res)

            expect(res.statusCode).toBe(404)
          }
        ),
        { numRuns: 50 }
      )
    }
  )

  it(
    'returns 404 for a CLEARED request with null certificateUrl',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constant(null), // placeholder to drive fc.assert
          async () => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const studentId = `ETS${suffix}`
            const requestId = crypto.randomUUID()

            await pool.query(
              `INSERT INTO "Student" (id, username, name, department, "isActivated")
               VALUES ($1, $2, $3, $4, true)
               ON CONFLICT (id) DO NOTHING`,
              [studentId, `user_${suffix}`, `Student ${suffix}`, 'CS']
            )
            createdStudentIds4.push(studentId)

            // CLEARED but certificateUrl intentionally left null
            await pool.query(
              `INSERT INTO clearance_requests (id, "studentId", status, blocked, "requestType", "certificateUrl")
               VALUES ($1, $2, 'CLEARED'::"ClearanceStatus", false, 'GRADUATION', NULL)`,
              [requestId, studentId]
            )
            createdRequestIds4.push(requestId)

            const { req, res } = makeReqRes({
              params: { requestId },
              user: { id: crypto.randomUUID(), role: 'ADMIN' },
            })

            await getCertificate(req, res)

            expect(res.statusCode).toBe(404)
          }
        ),
        { numRuns: 20 }
      )
    }
  )
})

// ---------------------------------------------------------------------------
// Property 5: Student ownership enforcement on download
// Feature: clearance-certificate, Property 5: For any authenticated user with
// role STUDENT and any requestId that does not belong to that student's own
// clearance request, a GET request to /api/clearance/certificate/:requestId
// should return HTTP 403.
// Validates: Requirements 2.3
// ---------------------------------------------------------------------------

const createdUserIds5 = []
const createdStudentIds5 = []
const createdRequestIds5 = []

afterEach(async () => {
  if (createdRequestIds5.length) {
    await pool.query(`DELETE FROM clearance_requests WHERE id = ANY($1)`, [createdRequestIds5])
    createdRequestIds5.length = 0
  }
  if (createdUserIds5.length) {
    await pool.query(`DELETE FROM "User" WHERE id = ANY($1)`, [createdUserIds5])
    createdUserIds5.length = 0
  }
  if (createdStudentIds5.length) {
    await pool.query(`DELETE FROM "Student" WHERE id = ANY($1)`, [createdStudentIds5])
    createdStudentIds5.length = 0
  }
})

describe('Property 5: Student ownership enforcement on download', () => {
  it(
    'returns 403 when a STUDENT requests a certificate that belongs to a different student',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constant(null), // drive fc.assert iterations
          async () => {
            const suffix1 = crypto.randomUUID().slice(0, 8)
            const suffix2 = crypto.randomUUID().slice(0, 8)

            // Student 1 — owns the clearance request
            const ownerStudentId = `ETS${suffix1}`
            const ownerUserId = crypto.randomUUID()
            const requestId = crypto.randomUUID()
            const existingUrl = `/uploads/certificates/${requestId}.pdf`

            // Student 2 — the attacker trying to download student 1's certificate
            const attackerStudentId = `ETS${suffix2}`
            const attackerUserId = crypto.randomUUID()

            // Insert Student 1
            await pool.query(
              `INSERT INTO "Student" (id, username, name, department, "isActivated")
               VALUES ($1, $2, $3, $4, true)
               ON CONFLICT (id) DO NOTHING`,
              [ownerStudentId, `user_${suffix1}`, `Owner Student ${suffix1}`, 'CS']
            )
            createdStudentIds5.push(ownerStudentId)

            // Insert User for Student 1
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId", "isVerified")
               VALUES ($1, $2, $3, $4, 'STUDENT', $5, true)
               ON CONFLICT (id) DO NOTHING`,
              [ownerUserId, `Owner ${suffix1}`, `owner_${suffix1}@test.com`, 'hashed', ownerStudentId]
            )
            createdUserIds5.push(ownerUserId)

            // Insert Student 2 (attacker)
            await pool.query(
              `INSERT INTO "Student" (id, username, name, department, "isActivated")
               VALUES ($1, $2, $3, $4, true)
               ON CONFLICT (id) DO NOTHING`,
              [attackerStudentId, `user_${suffix2}`, `Attacker Student ${suffix2}`, 'CS']
            )
            createdStudentIds5.push(attackerStudentId)

            // Insert User for Student 2 (attacker)
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId", "isVerified")
               VALUES ($1, $2, $3, $4, 'STUDENT', $5, true)
               ON CONFLICT (id) DO NOTHING`,
              [attackerUserId, `Attacker ${suffix2}`, `attacker_${suffix2}@test.com`, 'hashed', attackerStudentId]
            )
            createdUserIds5.push(attackerUserId)

            // Insert a CLEARED ClearanceRequest belonging to Student 1 with a certificateUrl
            await pool.query(
              `INSERT INTO clearance_requests (id, "studentId", status, blocked, "requestType", "certificateUrl")
               VALUES ($1, $2, 'CLEARED'::"ClearanceStatus", false, 'GRADUATION', $3)`,
              [requestId, ownerStudentId, existingUrl]
            )
            createdRequestIds5.push(requestId)

            // Attacker (Student 2) tries to download Student 1's certificate
            const { req, res } = makeReqRes({
              params: { requestId },
              user: { id: attackerUserId, role: 'STUDENT' },
            })

            await getCertificate(req, res)

            expect(res.statusCode).toBe(403)
          }
        ),
        { numRuns: 50 }
      )
    }
  )

  it(
    'allows a STUDENT to download their own certificate (no 403)',
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constant(null),
          async () => {
            const suffix = crypto.randomUUID().slice(0, 8)
            const ownerStudentId = `ETS${suffix}`
            const ownerUserId = crypto.randomUUID()
            const requestId = crypto.randomUUID()
            const existingUrl = `/uploads/certificates/${requestId}.pdf`

            // Insert Student
            await pool.query(
              `INSERT INTO "Student" (id, username, name, department, "isActivated")
               VALUES ($1, $2, $3, $4, true)
               ON CONFLICT (id) DO NOTHING`,
              [ownerStudentId, `user_${suffix}`, `Student ${suffix}`, 'CS']
            )
            createdStudentIds5.push(ownerStudentId)

            // Insert User linked to that Student
            await pool.query(
              `INSERT INTO "User" (id, name, email, password, role, "studentId", "isVerified")
               VALUES ($1, $2, $3, $4, 'STUDENT', $5, true)
               ON CONFLICT (id) DO NOTHING`,
              [ownerUserId, `Student ${suffix}`, `student_${suffix}@test.com`, 'hashed', ownerStudentId]
            )
            createdUserIds5.push(ownerUserId)

            // Insert CLEARED request with certificateUrl
            await pool.query(
              `INSERT INTO clearance_requests (id, "studentId", status, blocked, "requestType", "certificateUrl")
               VALUES ($1, $2, 'CLEARED'::"ClearanceStatus", false, 'GRADUATION', $3)`,
              [requestId, ownerStudentId, existingUrl]
            )
            createdRequestIds5.push(requestId)

            // Owner tries to download their own certificate
            const { req, res } = makeReqRes({
              params: { requestId },
              user: { id: ownerUserId, role: 'STUDENT' },
            })

            await getCertificate(req, res)

            // Should NOT be 403 — ownership check passes
            expect(res.statusCode).not.toBe(403)
          }
        ),
        { numRuns: 50 }
      )
    }
  )
})
