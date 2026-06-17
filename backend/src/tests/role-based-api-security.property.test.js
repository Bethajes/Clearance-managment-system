/**
 * Property-Based Tests — Property 17: Role-Based API Security
 * Library: fast-check  |  Runner: Vitest
 *
 * Validates: Requirements 10.1, 10.2, 10.4, 10.5
 */

import { describe, it, afterEach, expect, vi } from 'vitest'
import fc from 'fast-check'
import crypto from 'crypto'

// Mock services that use Prisma to avoid initialization errors in tests
vi.mock('../services/laptopClearanceIntegration.service.js', () => ({
  laptopClearanceIntegrationService: {
    runSecurityCheck: vi.fn(),
    releaseBlock: vi.fn(),
  }
}))
vi.mock('../services/certificate.service.js', () => ({
  certificateService: {
    generateCertificate: vi.fn(),
  }
}))
vi.mock('../services/autoVerification.pool.js', () => ({
  processRequestVerificationViaPool: vi.fn(),
}))

import pool from '../lib/db.js'
import { 
  getAnalytics, 
  listAllRequests 
} from '../controllers/clearance.controller.js'
import { requireDepartmentAssignment } from '../middleware/auth.middleware.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeReqRes({ user = {}, params = {}, query = {}, body = {} } = {}) {
  const req = { user, params, query, body }
  let statusCode = 200
  let responseBody = null
  const res = {
    status(code) { statusCode = code; return res },
    json(b) { responseBody = b; return res },
    get statusCode() { return statusCode },
    get body() { return responseBody },
  }
  const next = () => {}
  return { req, res, next }
}

const createdUserIds = []
const createdStudentIds = []
const createdDeptIds = []
const createdAssignmentIds = []
const createdRequestIds = []
const createdApprovalIds = []

afterEach(async () => {
  if (createdApprovalIds.length) await pool.query('DELETE FROM clearance_approvals WHERE id = ANY($1)', [createdApprovalIds])
  if (createdRequestIds.length) await pool.query('DELETE FROM clearance_requests WHERE id = ANY($1)', [createdRequestIds])
  if (createdStudentIds.length) await pool.query('DELETE FROM "Student" WHERE id = ANY($1)', [createdStudentIds])
  if (createdAssignmentIds.length) await pool.query('DELETE FROM department_assignments WHERE id = ANY($1)', [createdAssignmentIds])
  if (createdUserIds.length) await pool.query('DELETE FROM "User" WHERE id = ANY($1)', [createdUserIds])
  if (createdDeptIds.length) await pool.query('DELETE FROM clearance_departments WHERE id = ANY($1)', [createdDeptIds])
  
  createdUserIds.length = 0
  createdStudentIds.length = 0
  createdDeptIds.length = 0
  createdAssignmentIds.length = 0
  createdRequestIds.length = 0
  createdApprovalIds.length = 0
})

// ---------------------------------------------------------------------------
// Property 17.1: Officers cannot access unassigned departments
// ---------------------------------------------------------------------------
describe('Property 17.1: Officers cannot access unassigned departments', () => {
  it('requireDepartmentAssignment returns 403 if officer is not assigned to the department', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constant(null),
        async () => {
          const userId = crypto.randomUUID()
          const deptId1 = crypto.randomUUID()
          const deptId2 = crypto.randomUUID()
          // Setup: Create two departments, assign user to deptId1
          const code1 = `C1-${crypto.randomUUID().slice(0, 8)}`
          const code2 = `C2-${crypto.randomUUID().slice(0, 8)}`
          await pool.query('INSERT INTO clearance_departments (id, name, code) VALUES ($1, $2, $3)', [deptId1, 'Dept 1', code1])
          await pool.query('INSERT INTO clearance_departments (id, name, code) VALUES ($1, $2, $3)', [deptId2, 'Dept 2', code2])
          createdDeptIds.push(deptId1, deptId2)

          await pool.query('INSERT INTO "User" (id, name, email, password, role) VALUES ($1, $2, $3, $4, $5)', [userId, 'Officer', `${userId}@test.com`, 'hash', 'DEPARTMENT_OFFICER'])
          createdUserIds.push(userId)

          const assignId = crypto.randomUUID()
          await pool.query('INSERT INTO department_assignments (id, "departmentId", "userId") VALUES ($1, $2, $3)', [assignId, deptId1, userId])
          createdAssignmentIds.push(assignId)

          // Test: Access deptId1 (Assigned) -> Should pass
          const { req: req1, res: res1, next: next1 } = makeReqRes({
            user: { id: userId, role: 'DEPARTMENT_OFFICER' },
            params: { deptId: deptId1 }
          })
          
          let next1Called = false
          await requireDepartmentAssignment('deptId')(req1, res1, () => { next1Called = true })
          expect(next1Called).toBe(true)

          // Test: Access deptId2 (Unassigned) -> Should return 403
          const { req: req2, res: res2, next: next2 } = makeReqRes({
            user: { id: userId, role: 'DEPARTMENT_OFFICER' },
            params: { deptId: deptId2 }
          })

          let next2Called = false
          await requireDepartmentAssignment('deptId')(req2, res2, () => { next2Called = true })
          expect(res2.statusCode).toBe(403)
          expect(next2Called).toBe(false)
        }
      ),
      { numRuns: 20 }
    )
  })

  it('requireDepartmentAssignment(approvalId) returns 403 if officer is not assigned to the approval\'s department', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constant(null),
        async () => {
          const userId = crypto.randomUUID()
          const deptId1 = crypto.randomUUID()
          const deptId2 = crypto.randomUUID()
          const requestId = crypto.randomUUID()
          const approvalId = crypto.randomUUID()
          // Setup
          const code1 = `C1-${crypto.randomUUID().slice(0, 8)}`
          const code2 = `C2-${crypto.randomUUID().slice(0, 8)}`
          await pool.query('INSERT INTO clearance_departments (id, name, code) VALUES ($1, $2, $3)', [deptId1, 'Dept 1', code1])
          await pool.query('INSERT INTO clearance_departments (id, name, code) VALUES ($1, $2, $3)', [deptId2, 'Dept 2', code2])
          createdDeptIds.push(deptId1, deptId2)

          await pool.query('INSERT INTO "User" (id, name, email, password, role) VALUES ($1, $2, $3, $4, $5)', [userId, 'Officer', `${userId}@test.com`, 'hash', 'DEPARTMENT_OFFICER'])
          createdUserIds.push(userId)

          const assignId = crypto.randomUUID()
          await pool.query('INSERT INTO department_assignments (id, "departmentId", "userId") VALUES ($1, $2, $3)', [assignId, deptId1, userId])
          createdAssignmentIds.push(assignId)

          const studentId = `STU-${crypto.randomUUID().slice(0, 8)}`
          await pool.query('INSERT INTO "Student" (id, username, name, department) VALUES ($1, $2, $3, $4)', [studentId, studentId, 'Student 1', 'CS'])
          createdStudentIds.push(studentId)

          await pool.query('INSERT INTO clearance_requests (id, "studentId", status) VALUES ($1, $2, $3)', [requestId, studentId, 'PENDING'])
          createdRequestIds.push(requestId)

          // Create approval for deptId2 (Unassigned)
          await pool.query('INSERT INTO clearance_approvals (id, "requestId", "departmentId", status) VALUES ($1, $2, $3, $4)', [approvalId, requestId, deptId2, 'PENDING'])
          createdApprovalIds.push(approvalId)

          // Test: Access approval for unassigned department
          const { req, res } = makeReqRes({
            user: { id: userId, role: 'DEPARTMENT_OFFICER' },
            params: { approvalId }
          })

          let nextCalled = false
          await requireDepartmentAssignment('approvalId', 'approvalId')(req, res, () => { nextCalled = true })
          
          expect(res.statusCode).toBe(403)
          expect(nextCalled).toBe(false)
        }
      ),
      { numRuns: 20 }
    )
  })
})

// ---------------------------------------------------------------------------
// Property 17.2: Dashboard content tailoring (getAnalytics)
// ---------------------------------------------------------------------------
describe('Property 17.2: Dashboard content tailoring (getAnalytics)', () => {
  it('getAnalytics only returns metrics for assigned departments for officers', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constant(null),
        async () => {
          const userId = crypto.randomUUID()
          const deptId1 = crypto.randomUUID()
          const deptId2 = crypto.randomUUID()
          // Setup
          const code1 = `C1-${crypto.randomUUID().slice(0, 8)}`
          const code2 = `C2-${crypto.randomUUID().slice(0, 8)}`
          await pool.query('INSERT INTO clearance_departments (id, name, code) VALUES ($1, $2, $3)', [deptId1, 'Dept 1', code1])
          await pool.query('INSERT INTO clearance_departments (id, name, code) VALUES ($1, $2, $3)', [deptId2, 'Dept 2', code2])
          createdDeptIds.push(deptId1, deptId2)

          await pool.query('INSERT INTO "User" (id, name, email, password, role) VALUES ($1, $2, $3, $4, $5)', [userId, 'Officer', `${userId}@test.com`, 'hash', 'DEPARTMENT_OFFICER'])
          createdUserIds.push(userId)

          const assignId = crypto.randomUUID()
          await pool.query('INSERT INTO department_assignments (id, "departmentId", "userId") VALUES ($1, $2, $3)', [assignId, deptId1, userId])
          createdAssignmentIds.push(assignId)

          // Test: getAnalytics for officer
          const { req, res } = makeReqRes({
            user: { id: userId, role: 'DEPARTMENT_OFFICER', assignedDepartmentIds: [deptId1] }
          })

          await getAnalytics(req, res)

          expect(res.statusCode).toBe(200)
          const metrics = res.body.departmentMetrics
          
          // Should only contain deptId1
          expect(metrics.length).toBe(1)
          expect(metrics[0].departmentId).toBe(deptId1)
          expect(metrics.find(m => m.departmentId === deptId2)).toBeUndefined()
        }
      ),
      { numRuns: 10 }
    )
  })
})

// ---------------------------------------------------------------------------
// Property 17.3: Dashboard content tailoring (listAllRequests)
// ---------------------------------------------------------------------------
describe('Property 17.3: Dashboard content tailoring (listAllRequests)', () => {
  it('listAllRequests only returns requests involving assigned departments for officers', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constant(null),
        async () => {
          const userId = crypto.randomUUID()
          const deptId1 = crypto.randomUUID()
          const deptId2 = crypto.randomUUID()
          const reqId1 = crypto.randomUUID()
          const reqId2 = crypto.randomUUID()
          // Setup
          const code1 = `C1-${crypto.randomUUID().slice(0, 8)}`
          const code2 = `C2-${crypto.randomUUID().slice(0, 8)}`
          await pool.query('INSERT INTO clearance_departments (id, name, code) VALUES ($1, $2, $3)', [deptId1, 'Dept 1', code1])
          await pool.query('INSERT INTO clearance_departments (id, name, code) VALUES ($1, $2, $3)', [deptId2, 'Dept 2', code2])
          createdDeptIds.push(deptId1, deptId2)

          await pool.query('INSERT INTO "User" (id, name, email, password, role) VALUES ($1, $2, $3, $4, $5)', [userId, 'Officer', `${userId}@test.com`, 'hash', 'DEPARTMENT_OFFICER'])
          createdUserIds.push(userId)

          const assignId = crypto.randomUUID()
          await pool.query('INSERT INTO department_assignments (id, "departmentId", "userId") VALUES ($1, $2, $3)', [assignId, deptId1, userId])
          createdAssignmentIds.push(assignId)

          const studentId1 = `STU1-${crypto.randomUUID().slice(0, 8)}`
          const studentId2 = `STU2-${crypto.randomUUID().slice(0, 8)}`
          await pool.query('INSERT INTO "Student" (id, username, name, department) VALUES ($1, $2, $3, $4)', [studentId1, studentId1, 'Student 1', 'CS'])
          await pool.query('INSERT INTO "Student" (id, username, name, department) VALUES ($1, $2, $3, $4)', [studentId2, studentId2, 'Student 2', 'CS'])
          createdStudentIds.push(studentId1, studentId2)

          // reqId1 has approval in deptId1 (Assigned)
          await pool.query('INSERT INTO clearance_requests (id, "studentId", status) VALUES ($1, $2, $3)', [reqId1, studentId1, 'PENDING'])
          await pool.query('INSERT INTO clearance_approvals (id, "requestId", "departmentId", status) VALUES ($1, $2, $3, $4)', [crypto.randomUUID(), reqId1, deptId1, 'PENDING'])
          createdRequestIds.push(reqId1)

          // reqId2 only has approval in deptId2 (Unassigned)
          await pool.query('INSERT INTO clearance_requests (id, "studentId", status) VALUES ($1, $2, $3)', [reqId2, studentId2, 'PENDING'])
          await pool.query('INSERT INTO clearance_approvals (id, "requestId", "departmentId", status) VALUES ($1, $2, $3, $4)', [crypto.randomUUID(), reqId2, deptId2, 'PENDING'])
          createdRequestIds.push(reqId2)

          // Test: listAllRequests for officer
          const { req, res } = makeReqRes({
            user: { id: userId, role: 'DEPARTMENT_OFFICER', assignedDepartmentIds: [deptId1] }
          })

          await listAllRequests(req, res)

          expect(res.statusCode).toBe(200)
          const requests = res.body.data
          
          // Should only contain reqId1
          expect(requests.some(r => r.id === reqId1)).toBe(true)
          expect(requests.some(r => r.id === reqId2)).toBe(false)
        }
      ),
      { numRuns: 10 }
    )
  })
})
