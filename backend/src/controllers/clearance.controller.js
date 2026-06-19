import pool from '../lib/db.js'
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import NodeCache from 'node-cache'
import { withCache } from '../lib/cacheWrapper.js'
import { certificateService } from '../services/certificate.service.js'
import { laptopClearanceIntegrationService } from '../services/laptopClearanceIntegration.service.js'
import { processRequestVerificationViaPool } from '../services/autoVerification.pool.js'
import {
  createBulkJob,
  updateBulkJob,
  completeBulkJob,
  getBulkJob,
} from '../services/bulkJob.service.js'
import { initiateClearanceForStudent, searchStudentsInCentralDb } from '../services/clearanceVisibility.service.js'
import { buildStudentDashboard, aggregateRejectionReasons } from '../services/studentDashboard.service.js'
import {
  handleStudentDataChangeViaPool,
  reverifyDepartmentsForStudentViaPool,
} from '../services/reVerification.pool.js'
import { queryVerificationAuditLogs } from '../services/verificationAudit.service.js'
import { applyManualOverrideViaPool } from '../services/overrideVerification.service.js'
import { getIo } from '../lib/websocket.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const CERTIFICATES_DIR = path.join(__dirname, '../../uploads/certificates')

// Cache for department queues (TTL: 30 seconds to keep it relatively fresh)
// Requirements: Property 25
const queueCache = new NodeCache({ stdTTL: 30, checkperiod: 60 })

// Helper to emit real-time clearance updates to guards and students
const emitClearanceUpdate = async (studentId) => {
  const io = getIo()
  if (!io) return

  try {
    const dashboard = await buildStudentDashboard(studentId)
    if (dashboard) {
      const payload = {
        studentId,
        studentName: dashboard.request.studentName || studentId,
        isFullyCleared: dashboard.request.isFullyCleared,
        blockingDepts: dashboard.request.blockingDepartments,
        status: dashboard.request.status,
      }
      
      // Emit to the specific student
      io.to(`clearance:${studentId}`).emit('clearance-update', payload)
      
      // Emit to guards/admins for the dashboard notification
      io.emit('clearance-update', payload)
    }
  } catch (err) {
    console.error('FAILED TO EMIT CLEARANCE UPDATE:', err)
  }
}

// ─── initiateRequest — POST /api/clearance/initiate ──────────────────────────
// Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7
export const initiateRequest = async (req, res) => {
  // Req 1.7: only STUDENT role may initiate (enforced by allowRoles in routes,
  // but we double-check here for defence-in-depth)
  if (req.user.role !== 'STUDENT') {
    return res.status(403).json({ message: 'Only students can initiate clearance requests' })
  }

  const { academicYear, semester, requestType = 'GRADUATION' } = req.body
  const userId = req.user.id

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // Resolve the student record linked to this user
    const userRes = await client.query(
      `SELECT "studentId" FROM "User" WHERE id = $1`,
      [userId]
    )
    if (!userRes.rows[0] || !userRes.rows[0].studentId) {
      await client.query('ROLLBACK')
      return res.status(400).json({ message: 'No student record linked to this account' })
    }
    const studentId = userRes.rows[0].studentId

    // Req 1.2: reject if an active request of the same requestType already exists
    const activeCheck = await client.query(
      `SELECT id FROM clearance_requests
       WHERE "studentId" = $1
         AND "requestType" = $2
         AND status IN ('PENDING', 'PARTIALLY_CLEARED')
       LIMIT 1`,
      [studentId, requestType]
    )
    if (activeCheck.rows.length > 0) {
      await client.query('ROLLBACK')
      return res.status(409).json({
        message: `You already have an active clearance request of type ${requestType}. Please wait for it to be processed.`,
      })
    }

    // Req 1.3: 24-hour cooldown after a REJECTED request of the same requestType
    const rejectedCheck = await client.query(
      `SELECT "requestedAt" FROM clearance_requests
       WHERE "studentId" = $1
         AND "requestType" = $2
         AND status = 'REJECTED'
       ORDER BY "requestedAt" DESC
       LIMIT 1`,
      [studentId, requestType]
    )
    if (rejectedCheck.rows.length > 0) {
      const rejectedAt = new Date(rejectedCheck.rows[0].requestedAt)
      const hoursSinceRejection = (Date.now() - rejectedAt.getTime()) / (1000 * 60 * 60)
      if (hoursSinceRejection < 24) {
        const remainingHours = Math.ceil(24 - hoursSinceRejection)
        await client.query('ROLLBACK')
        return res.status(429).json({
          message: `Your previous request was rejected. Please wait ${remainingHours} more hour(s) before reapplying.`,
          remainingHours,
        })
      }
    }

    // Req 1.1: fetch all active departments
    const deptRes = await client.query(
      `SELECT id, code, name FROM clearance_departments WHERE "isActive" = true ORDER BY "orderIndex" ASC`
    )
    const departments = deptRes.rows

    // Req 1.4: laptop security check — find any STOLEN laptop owned by this user
    // Requirement 7: If laptop status is STOLEN, automatically reject Laptop Security clearance
    const stolenLaptopCheck = await client.query(
      `SELECT id FROM "Laptop"
       WHERE "ownerId" = $1 AND "securityStatus" = 'STOLEN'
       LIMIT 1`,
      [userId]
    )
    const stolenLaptop = stolenLaptopCheck.rows[0] || null

    // Create the ClearanceRequest
    const requestId = crypto.randomUUID()
    
    // Determine overall status based on whether it's blocked by a stolen laptop
    // If blocked, status is REJECTED
    // Requirement 8: Final clearance is automatically approved only when all office statuses are APPROVED.
    // Default is APPROVED, so if no stolen laptop, it can be CLEARED immediately.
    const initialRequestStatus = stolenLaptop ? 'REJECTED' : 'CLEARED'

    const requestRes = await client.query(
      `INSERT INTO clearance_requests
         (id, "studentId", "requestedById", status, blocked, "blockedByLaptopId", "academicYear", semester, "requestType")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        requestId,
        studentId,
        userId,
        initialRequestStatus,
        stolenLaptop !== null,
        stolenLaptop ? stolenLaptop.id : null,
        academicYear || null,
        semester || null,
        requestType,
      ]
    )
    const clearanceRequest = requestRes.rows[0]

    // Create one ClearanceApproval per active department
    // Requirement 4: Default status for every department is APPROVED
    const approvals = []
    for (const dept of departments) {
      const approvalId = crypto.randomUUID()
      let status = 'APPROVED'
      let comment = null
      let issueType = null

      // Requirement 7: If laptop status is STOLEN, automatically reject Laptop Security clearance
      if (dept.code === 'LAPTOP_SECURITY' && stolenLaptop) {
        status = 'REJECTED'
        comment = 'Automatically rejected due to STOLEN laptop status.'
        issueType = 'STOLEN_LAPTOP'
      }

      const approvalRes = await client.query(
        `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status, comment, "issueType", "actedAt")
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [approvalId, requestId, dept.id, status, comment, issueType, status === 'APPROVED' ? new Date() : null]
      )
      approvals.push({ ...approvalRes.rows[0], department_name: dept.name, department_code: dept.code })
    }

    // Req 1.5: insert audit log
    const auditId = crypto.randomUUID()
    await client.query(
      `INSERT INTO clearance_audit_logs (id, "requestId", action, "performedById", meta)
       VALUES ($1, $2, 'REQUEST_INITIATED', $3, $4)`,
      [auditId, requestId, userId, JSON.stringify({ requestType, academicYear, semester, autoApproved: !stolenLaptop })]
    )

    await client.query('COMMIT')

    // Return full request with approvals and department names
    res.status(201).json({
      message: 'Clearance request initiated successfully',
      request: {
        ...clearanceRequest,
        approvals,
      },
    })
  } catch (err) {
    if (client) await client.query('ROLLBACK')
    console.error('INITIATE CLEARANCE ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  } finally {
    if (client) client.release()
  }
}

// ─── getStatus — GET /api/clearance/status/:studentId ────────────────────────
// Requirements: 2.1–2.5, 5.1, 5.4 (auto-verification dashboard)
export const getStatus = async (req, res) => {
  // Handle studentId from path param or regex group
  let studentId = req.params.studentId || req.params[0]
  if (studentId) studentId = decodeURIComponent(studentId)
  
  const { id: userId, role } = req.user

  try {
    if (role === 'STUDENT') {
      const userRes = await pool.query(`SELECT "studentId" FROM "User" WHERE id = $1`, [userId])
      const ownStudentId = userRes.rows[0]?.studentId
      if (ownStudentId !== studentId) {
        return res.status(403).json({ message: 'You can only view your own clearance status' })
      }
    }

    const dashboard = await buildStudentDashboard(studentId)
    if (!dashboard) {
      return res.status(404).json({ message: 'Student record not found' })
    }

    res.json(dashboard)
  } catch (err) {
    console.error('GET STATUS ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── overrideAutoVerification — POST /api/clearance/auto-verify/override/:approvalId
// Requirements 8.1, 8.2, 8.5 — Property 14
export const overrideAutoVerification = async (req, res) => {
  const { approvalId } = req.params
  const { justification, decision } = req.body
  const { id: userId, role } = req.user

  try {
    const result = await applyManualOverrideViaPool(approvalId, {
      justification,
      decision,
      performedById: userId,
      role,
    })

    res.json({
      message: 'Manual override applied successfully',
      ...result,
    })
  } catch (err) {
    if (err.statusCode === 400) {
      return res.status(400).json({ message: err.message })
    }
    if (err.statusCode === 403) {
      return res.status(403).json({ message: err.message, code: err.code })
    }
    if (err.statusCode === 404) {
      return res.status(404).json({ message: err.message })
    }
    if (err.statusCode === 409) {
      return res.status(409).json({ message: err.message })
    }
    console.error('MANUAL OVERRIDE ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── getVerificationAuditLogs — GET /api/clearance/auto-verify/audit-logs ────
// Requirements 7.5, 10.3 — Property 13
export const getVerificationAuditLogs = async (req, res) => {
  const {
    studentId,
    departmentCode,
    action,
    dateFrom,
    dateTo,
    page: pageParam = '1',
    pageSize: pageSizeParam = '50',
  } = req.query

  const page = Math.max(1, parseInt(pageParam, 10) || 1)
  const pageSize = Math.min(100, Math.max(1, parseInt(pageSizeParam, 10) || 50))

  try {
    const result = await queryVerificationAuditLogs({
      filters: { studentId, departmentCode, action, dateFrom, dateTo },
      user: req.user,
      page,
      pageSize,
    })
    res.json(result)
  } catch (err) {
    console.error('GET AUDIT LOGS ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── triggerReVerification — POST /api/clearance/auto-verify/reverify/:studentId
// Requirements 5.5 — re-verify after central database issue resolution
export const triggerReVerification = async (req, res) => {
  let studentId = req.params.studentId || req.params[0]
  if (studentId) studentId = decodeURIComponent(studentId)
  
  const { dataSource, departmentCode } = req.body ?? {}
  const { id: userId, role } = req.user

  if (role === 'STUDENT') {
    const userRes = await pool.query(`SELECT "studentId" FROM "User" WHERE id = $1`, [userId])
    if (userRes.rows[0]?.studentId !== studentId) {
      return res.status(403).json({ message: 'You can only trigger re-verification for your own record' })
    }
  }

  try {
    let result
    if (dataSource) {
      result = await handleStudentDataChangeViaPool(studentId, String(dataSource))
    } else if (departmentCode) {
      result = await reverifyDepartmentsForStudentViaPool(studentId, [String(departmentCode)])
    } else {
      return res.status(400).json({
        message: 'Provide "dataSource" (e.g. library_records) or "departmentCode" (e.g. LIBRARY)',
      })
    }

    if (result.skipped) {
      return res.status(409).json({ message: 'Re-verification skipped', ...result })
    }

    const dashboard = await buildStudentDashboard(studentId)

    res.json({
      message: 'Re-verification completed',
      ...result,
      dashboard,
    })
  } catch (err) {
    console.error('REVERIFICATION ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── getDepartmentQueue — GET /api/clearance/department/:deptId/queue ────────
// Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
export const getDepartmentQueue = async (req, res) => {
  const { deptId } = req.params
  const { id: userId, role } = req.user
  const {
    status: filterStatus,
    dateFrom,
    dateTo,
    search,
    page: pageParam = '1',
    pageSize: pageSizeParam = '20',
  } = req.query

  const page = Math.max(1, parseInt(pageParam, 10) || 1)
  const pageSize = Math.max(1, parseInt(pageSizeParam, 10) || 20)
  const offset = (page - 1) * pageSize

  // Check cache first (Requirement: Property 25)
  const cacheKey = `queue:${deptId}:${filterStatus}:${dateFrom}:${dateTo}:${search}:${page}:${pageSize}`
  const cachedData = queueCache.get(cacheKey)
  if (cachedData) {
    return res.json({ ...cachedData, cached: true })
  }

  // Req 3.5: verify department exists and is active
  const deptRes = await withCache(`dept:${deptId}`, () => pool.query(
    `SELECT id, name FROM clearance_departments WHERE id = $1 AND "isActive" = true`,
    [deptId]
  ))
  if (deptRes.rows.length === 0) {
    return res.status(404).json({ message: 'Department not found or is inactive' })
  }
  const department = deptRes.rows[0]

  // Req 3.3: verify officer is assigned to this department or is ADMIN
  if (role !== 'ADMIN') {
    const assignmentRes = await withCache(`assignment:${deptId}:${userId}`, () => pool.query(
      `SELECT id FROM department_assignments WHERE "departmentId" = $1 AND "userId" = $2`,
      [deptId, userId]
    ))
    if (assignmentRes.rows.length === 0) {
      return res.status(403).json({ message: 'You are not assigned to this department' })
    }
  }

  // Build dynamic WHERE clauses for optional filters
  // Req 3.2: filter by status, dateFrom, dateTo, search
  const conditions = [`ca."departmentId" = $1`]
  const params = [deptId]
  let paramIdx = 2

  if (filterStatus) {
    conditions.push(`ca.status = $${paramIdx}::"DepartmentApprovalStatus"`)
    params.push(filterStatus)
    paramIdx++
  }

  if (dateFrom) {
    conditions.push(`cr."requestedAt" >= $${paramIdx}`)
    params.push(new Date(dateFrom))
    paramIdx++
  }

  if (dateTo) {
    conditions.push(`cr."requestedAt" <= $${paramIdx}`)
    params.push(new Date(dateTo))
    paramIdx++
  }

  if (search) {
    conditions.push(
      `(s.name ILIKE $${paramIdx} OR s.id ILIKE $${paramIdx})`
    )
    params.push(`%${search}%`)
    paramIdx++
  }

  const whereClause = conditions.join(' AND ')

  // Req 3.6: get total count for pagination metadata
  const countRes = await pool.query(
    `SELECT COUNT(*) AS total
     FROM clearance_approvals ca
     JOIN clearance_requests cr ON cr.id = ca."requestId"
     JOIN "Student" s ON s.id = cr."studentId"
     WHERE ${whereClause}`,
    params
  )
  const total = parseInt(countRes.rows[0].total, 10)
  const totalPages = Math.ceil(total / pageSize)

  // Req 3.1, 3.2, 3.3, 3.4: fetch paginated results with auto-verification status,
  // failure reasons, auto-approval timestamps, and criteria met (Req 7: transparency)
  const dataRes = await pool.query(
    `SELECT
       ca.id AS "approvalId",
       ca."requestId",
       ca."departmentId",
       ca."approverId",
       ca.status AS "approvalStatus",
       ca.comment,
       ca."actedAt",
       ca."autoApproved",
       ca."verificationStatus",
       ca."needsManualReview",
       ca."reviewReasons",
       ca."verificationFailureReasons",
       ca."verificationResult",
       cr.status AS "requestStatus",
       cr."requestedAt",
       cr."requestType",
       cr."academicYear",
       cr.semester,
       cr.blocked AS "requestBlocked",
       s.id AS "studentId",
       s.name AS "studentName",
       $${paramIdx}::text AS "departmentName"
     FROM clearance_approvals ca
     JOIN clearance_requests cr ON cr.id = ca."requestId"
     JOIN "Student" s ON s.id = cr."studentId"
     WHERE ${whereClause}
     ORDER BY cr."requestedAt" ASC
     LIMIT $${paramIdx + 1} OFFSET $${paramIdx + 2}`,
    [...params, department.name, pageSize, offset]
  )

  // Req 3.2, 3.3, 3.4 (Req 7: transparency): enrich each row with human-readable flags
  const enrichedRows = dataRes.rows.map(row => ({
    ...row,
    // Clearly indicates cases auto-verified vs requiring manual attention
    isAutoVerified: row.autoApproved === true,
    requiresManualReview: row.needsManualReview === true,
    // Surface failure reasons for manual review cases (Req 3.3)
    verificationFailureReasons: row.verificationFailureReasons ?? row.reviewReasons ?? null,
    // Surface auto-approval timestamp and criteria met for auto-approved cases (Req 3.4)
    autoApprovalTimestamp: row.autoApproved ? row.actedAt : null,
    criteriaMet: row.autoApproved
      ? (row.verificationResult?.verificationCriteria ?? null)
      : null,
  }))

  // Req 3.6: return pagination metadata
  const responseData = {
    data: enrichedRows,
    pagination: {
      total,
      page,
      pageSize,
      totalPages,
    },
  }

  // Cache the response (Requirement: Property 25)
  queueCache.set(cacheKey, responseData)

  res.json(responseData)
}

// ─── approveRequest — POST /api/clearance/approve/:approvalId ────────────────
// Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7
export const approveRequest = async (req, res) => {
  const { approvalId } = req.params
  const { comment } = req.body
  const { id: userId, role } = req.user

  // Req 4.1: fetch the ClearanceApproval
  const approvalCheck = await pool.query(
    `SELECT ca.id, ca.status, ca."departmentId", ca."requestId",
            cd.name AS department_name,
            cr."studentId", cr.blocked, cr."blockedReason"
     FROM clearance_approvals ca
     JOIN clearance_departments cd ON cd.id = ca."departmentId"
     JOIN clearance_requests cr ON cr.id = ca."requestId"
     WHERE ca.id = $1`,
    [approvalId]
  )
  if (approvalCheck.rows.length === 0) {
    return res.status(404).json({ message: 'Clearance approval not found' })
  }
  const approval = approvalCheck.rows[0]

  if (approval.blocked) {
    return res.status(403).json({
      message:
        approval.blockedReason ||
        'This clearance request is blocked due to a laptop security issue.',
      code: 'CLEARANCE_BLOCKED',
    })
  }

  // Req 4.6: Allow updating status even if already acted upon (to support re-approval)
  // Removed the 409 conflict check to allow "Approve again after issue is resolved"

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // Req 4.1: set approval to APPROVED
    await client.query(
      `UPDATE clearance_approvals
       SET status = 'APPROVED', "approverId" = $1, "actedAt" = NOW(), comment = $2
       WHERE id = $3`,
      [userId, comment || null, approvalId]
    )

    // Req 4.2 / 4.3: re-evaluate parent ClearanceRequest status
    const allApprovalsRes = await client.query(
      `SELECT status FROM clearance_approvals WHERE "requestId" = $1`,
      [approval.requestId]
    )
    const allStatuses = allApprovalsRes.rows.map(r => r.status)
    const anyRejected = allStatuses.includes('REJECTED')
    const anyHold = allStatuses.includes('HOLD')
    const allResolved = allStatuses.every(s => s === 'APPROVED' || s === 'SKIPPED')
    const anyApproved = allStatuses.some(s => s === 'APPROVED' || s === 'SKIPPED')

    let newRequestStatus = 'PENDING'
    if (anyRejected) newRequestStatus = 'REJECTED'
    else if (anyHold) newRequestStatus = 'PARTIALLY_CLEARED'
    else if (allResolved) newRequestStatus = 'CLEARED'
    else if (anyApproved) newRequestStatus = 'PARTIALLY_CLEARED'

    // Get current status to see if it changed
    const currentStatusRes = await client.query(
      `SELECT status FROM clearance_requests WHERE id = $1`,
      [approval.requestId]
    )
    const oldRequestStatus = currentStatusRes.rows[0]?.status

    if (oldRequestStatus !== newRequestStatus) {
      await client.query(
        `UPDATE clearance_requests SET status = $1 WHERE id = $2`,
        [newRequestStatus, approval.requestId]
      )

      // Log status change
      const statusAuditId = crypto.randomUUID()
      await client.query(
        `INSERT INTO clearance_audit_logs (id, "requestId", action, "performedById", meta)
         VALUES ($1, $2, 'STATUS_CHANGED', $3, $4)`,
        [statusAuditId, approval.requestId, userId, JSON.stringify({ oldStatus: oldRequestStatus, newStatus: newRequestStatus })]
      )
    }

    // Req 4.4: insert audit log for department action
    const auditId = crypto.randomUUID()
    await client.query(
      `INSERT INTO clearance_audit_logs (id, "requestId", action, "performedById", meta)
       VALUES ($1, $2, 'DEPARTMENT_APPROVED', $3, $4)`,
      [auditId, approval.requestId, userId, JSON.stringify({ departmentId: approval.departmentId })]
    )

    // Req 4.5: create Notification for the student
    const notifId = crypto.randomUUID()
    await client.query(
      `INSERT INTO "Notification" (id, type, title, body, "clearanceRequestId", "studentId")
       VALUES ($1, 'CLEARANCE_APPROVED', $2, $3, $4, $5)`,
      [
        notifId,
        'Clearance Approved',
        `Your clearance request has been approved by ${approval.department_name}`,
        approval.requestId,
        approval.studentId,
      ]
    )

    await client.query('COMMIT')

    // Req 4.1, 4.2, 4.3: fire-and-forget certificate generation when request is CLEARED
    if (newRequestStatus === 'CLEARED') {
      const studentRes = await pool.query(
        `SELECT s.name AS "studentName", s.id AS "studentId", s.department
         FROM "Student" s
         WHERE s.id = $1`,
        [approval.studentId]
      )
      const student = studentRes.rows[0]
      if (student) {
        certificateService
          .generateCertificate({
            requestId: approval.requestId,
            studentName: student.studentName,
            studentId: student.studentId,
            department: student.department,
            completionDate: new Date(),
          })
          .catch(err => console.error('CERTIFICATE GENERATION ERROR:', err))
      }
    }

    // Trigger real-time sync
    emitClearanceUpdate(approval.studentId)

    res.json({
      message: 'Clearance approval approved successfully',
      requestStatus: newRequestStatus,
    })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('APPROVE CLEARANCE ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  } finally {
    client.release()
  }
}

// ─── holdRequest — POST /api/clearance/hold/:approvalId ─────────────────
// Requirements: 6.0 (Officer actions: Place Hold)
export const holdRequest = async (req, res) => {
  const { approvalId } = req.params
  const { comment } = req.body
  const { id: userId } = req.user

  // Req 6: comment must be present and non-blank for HOLD
  if (!comment || comment.trim() === '') {
    return res.status(400).json({ message: 'A reason (comment) is required to place a hold' })
  }

  const approvalCheck = await pool.query(
    `SELECT ca.id, ca.status, ca."departmentId", ca."requestId",
            cd.name AS department_name,
            cr."studentId", cr.blocked, cr."blockedReason"
     FROM clearance_approvals ca
     JOIN clearance_departments cd ON cd.id = ca."departmentId"
     JOIN clearance_requests cr ON cr.id = ca."requestId"
     WHERE ca.id = $1`,
    [approvalId]
  )
  if (approvalCheck.rows.length === 0) {
    return res.status(404).json({ message: 'Clearance approval not found' })
  }
  const approval = approvalCheck.rows[0]

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // Set approval to HOLD
    await client.query(
      `UPDATE clearance_approvals
       SET status = 'HOLD', "approverId" = $1, "actedAt" = NOW(), comment = $2
       WHERE id = $3`,
      [userId, comment.trim(), approvalId]
    )

    // Re-evaluate parent ClearanceRequest status
    const allApprovalsRes = await client.query(
      `SELECT status FROM clearance_approvals WHERE "requestId" = $1`,
      [approval.requestId]
    )
    const allStatuses = allApprovalsRes.rows.map(r => r.status)
    const anyRejected = allStatuses.includes('REJECTED')
    const anyHold = allStatuses.includes('HOLD')
    const allResolved = allStatuses.every(s => s === 'APPROVED' || s === 'SKIPPED')

    let newRequestStatus = 'PENDING'
    if (anyRejected) newRequestStatus = 'REJECTED'
    else if (anyHold) newRequestStatus = 'PARTIALLY_CLEARED'
    else if (allResolved) newRequestStatus = 'CLEARED'

    const currentStatusRes = await client.query(
      `SELECT status FROM clearance_requests WHERE id = $1`,
      [approval.requestId]
    )
    const oldRequestStatus = currentStatusRes.rows[0]?.status

    if (oldRequestStatus !== newRequestStatus) {
      await client.query(
        `UPDATE clearance_requests SET status = $1 WHERE id = $2`,
        [newRequestStatus, approval.requestId]
      )

      // Log status change
      await client.query(
        `INSERT INTO clearance_audit_logs (id, "requestId", action, "performedById", meta)
         VALUES ($1, $2, 'STATUS_CHANGED', $3, $4)`,
        [crypto.randomUUID(), approval.requestId, userId, JSON.stringify({ oldStatus: oldRequestStatus, newStatus: newRequestStatus })]
      )
    }

    // Log department action
    await client.query(
      `INSERT INTO clearance_audit_logs (id, "requestId", action, "performedById", meta)
       VALUES ($1, $2, 'DEPARTMENT_HOLD', $3, $4)`,
      [
        crypto.randomUUID(),
        approval.requestId,
        userId,
        JSON.stringify({ departmentId: approval.departmentId, comment: comment.trim() }),
      ]
    )

    // Create Notification for the student
    await client.query(
      `INSERT INTO "Notification" (id, type, title, body, "clearanceRequestId", "studentId")
       VALUES ($1, 'CLEARANCE_HOLD', $2, $3, $4, $5)`,
      [
        crypto.randomUUID(),
        'Clearance Put on Hold',
        `Your clearance has been put on hold by ${approval.department_name}: ${comment.trim()}`,
        approval.requestId,
        approval.studentId,
      ]
    )

    await client.query('COMMIT')

    // Trigger real-time sync
    emitClearanceUpdate(approval.studentId)

    res.json({
      message: 'Clearance approval put on hold successfully',
      requestStatus: newRequestStatus,
    })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('HOLD CLEARANCE ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  } finally {
    client.release()
  }
}

// ─── rejectRequest — POST /api/clearance/reject/:approvalId ─────────────────
// Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7
export const rejectRequest = async (req, res) => {
  const { approvalId } = req.params
  const { comment } = req.body
  const { id: userId, role } = req.user

  // Req 5.2: comment must be present and non-blank
  if (!comment || comment.trim() === '') {
    return res.status(400).json({ message: 'A rejection reason (comment) is required' })
  }

  // Fetch the ClearanceApproval with department and student info
  const approvalCheck = await pool.query(
    `SELECT ca.id, ca.status, ca."departmentId", ca."requestId",
            cd.name AS department_name,
            cr."studentId", cr.blocked, cr."blockedReason"
     FROM clearance_approvals ca
     JOIN clearance_departments cd ON cd.id = ca."departmentId"
     JOIN clearance_requests cr ON cr.id = ca."requestId"
     WHERE ca.id = $1`,
    [approvalId]
  )
  // Req 5.1: 404 if not found
  if (approvalCheck.rows.length === 0) {
    return res.status(404).json({ message: 'Clearance approval not found' })
  }
  const approval = approvalCheck.rows[0]

  if (approval.blocked) {
    return res.status(403).json({
      message:
        approval.blockedReason ||
        'This clearance request is blocked due to a laptop security issue.',
      code: 'CLEARANCE_BLOCKED',
    })
  }

  // Req 5.6: Allow updating status even if already acted upon
  // Removed the 409 conflict check to allow re-evaluating decisions

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // Req 5.1: set approval to REJECTED with approverId, actedAt, and comment
    await client.query(
      `UPDATE clearance_approvals
       SET status = 'REJECTED', "approverId" = $1, "actedAt" = NOW(), comment = $2
       WHERE id = $3`,
      [userId, comment.trim(), approvalId]
    )

    // Req 5.3: update parent ClearanceRequest status to REJECTED
    // Get current status to see if it changed
    const currentStatusRes = await client.query(
      `SELECT status FROM clearance_requests WHERE id = $1`,
      [approval.requestId]
    )
    const oldRequestStatus = currentStatusRes.rows[0]?.status

    if (oldRequestStatus !== 'REJECTED') {
      await client.query(
        `UPDATE clearance_requests SET status = 'REJECTED' WHERE id = $1`,
        [approval.requestId]
      )

      // Log status change
      const statusAuditId = crypto.randomUUID()
      await client.query(
        `INSERT INTO clearance_audit_logs (id, "requestId", action, "performedById", meta)
         VALUES ($1, $2, 'STATUS_CHANGED', $3, $4)`,
        [statusAuditId, approval.requestId, userId, JSON.stringify({ oldStatus: oldRequestStatus, newStatus: 'REJECTED' })]
      )
    }

    // Req 5.4: insert audit log with action DEPARTMENT_REJECTED and comment in meta
    const auditId = crypto.randomUUID()
    await client.query(
      `INSERT INTO clearance_audit_logs (id, "requestId", action, "performedById", meta)
       VALUES ($1, $2, 'DEPARTMENT_REJECTED', $3, $4)`,
      [
        auditId,
        approval.requestId,
        userId,
        JSON.stringify({ departmentId: approval.departmentId, comment: comment.trim() }),
      ]
    )

    // Req 5.5: create Notification of type CLEARANCE_REJECTED for the student with reason
    const notifId = crypto.randomUUID()
    await client.query(
      `INSERT INTO "Notification" (id, type, title, body, "clearanceRequestId", "studentId")
       VALUES ($1, 'CLEARANCE_REJECTED', $2, $3, $4, $5)`,
      [
        notifId,
        'Clearance Rejected',
        `Your clearance request was rejected by ${approval.department_name}: ${comment.trim()}`,
        approval.requestId,
        approval.studentId,
      ]
    )

    await client.query('COMMIT')

    // Trigger real-time sync
    emitClearanceUpdate(approval.studentId)

    const aggregatedRes = await pool.query(
      `SELECT ca.*, cd.name AS department_name, cd.code AS department_code
       FROM clearance_approvals ca
       JOIN clearance_departments cd ON cd.id = ca."departmentId"
       WHERE ca."requestId" = $1`,
      [approval.requestId]
    )
    const aggregatedRejections = aggregateRejectionReasons(aggregatedRes.rows)

    res.json({
      message: 'Clearance approval rejected successfully',
      requestStatus: 'REJECTED',
      aggregatedRejections,
    })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('REJECT CLEARANCE ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  } finally {
    client.release()
  }
}

// ─── resetRequest — POST /api/clearance/reset/:requestId ────────────────────
// Requirements: 6.1, 6.2, 6.3, 6.4, 6.5
export const resetRequest = async (req, res) => {
  const { requestId } = req.params
  const { id: userId, role } = req.user

  // Req 6.5: only ADMIN may reset (enforced by allowRoles in routes, double-checked here)
  if (role !== 'ADMIN') {
    return res.status(403).json({ message: 'Only admins can reset clearance requests' })
  }

  // Req 6.4: fetch the ClearanceRequest; return 400 if not found or not REJECTED
  const requestCheck = await pool.query(
    `SELECT id, status, "studentId", "requestedById" FROM clearance_requests WHERE id = $1`,
    [requestId]
  )
  if (requestCheck.rows.length === 0) {
    return res.status(400).json({ message: 'Clearance request not found' })
  }
  const clearanceRequest = requestCheck.rows[0]
  if (clearanceRequest.status !== 'REJECTED') {
    return res.status(400).json({
      message: `Cannot reset a request with status '${clearanceRequest.status}'. Only REJECTED requests can be reset.`,
    })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // Req 6.1: set all REJECTED ClearanceApproval records back to PENDING
    await client.query(
      `UPDATE clearance_approvals
       SET status = 'PENDING', "approverId" = NULL, "actedAt" = NULL, comment = NULL
       WHERE "requestId" = $1 AND status = 'REJECTED'`,
      [requestId]
    )

    // Req 6.2: re-run laptop security check
    // Find the student's user id to check their laptops
    const userRes = await client.query(
      `SELECT id FROM "User" WHERE "studentId" = $1`,
      [clearanceRequest.studentId]
    )
    const studentUserId = userRes.rows[0]?.id || clearanceRequest.requestedById

    const laptopCheck = await client.query(
      `SELECT id FROM "Laptop"
       WHERE "ownerId" = $1 AND "securityStatus" IN ('LOST', 'STOLEN')
       LIMIT 1`,
      [studentUserId]
    )
    const blockedLaptop = laptopCheck.rows[0] || null

    // Req 6.1: recompute ClearanceRequest status based on remaining approvals
    const approvalsRes = await client.query(
      `SELECT status FROM clearance_approvals WHERE "requestId" = $1`,
      [requestId]
    )
    const allStatuses = approvalsRes.rows.map(r => r.status)
    const anyApproved = allStatuses.some(s => s === 'APPROVED' || s === 'SKIPPED')
    const newStatus = anyApproved ? 'PARTIALLY_CLEARED' : 'PENDING'

    // Req 6.2: update blocked fields based on re-check result
    await client.query(
      `UPDATE clearance_requests
       SET status = $1, blocked = $2, "blockedByLaptopId" = $3
       WHERE id = $4`,
      [newStatus, blockedLaptop !== null, blockedLaptop ? blockedLaptop.id : null, requestId]
    )

    // Req 6.3: insert audit log with action REQUEST_RESET
    const auditId = crypto.randomUUID()
    await client.query(
      `INSERT INTO clearance_audit_logs (id, "requestId", action, "performedById", meta)
       VALUES ($1, $2, 'REQUEST_RESET', $3, $4)`,
      [auditId, requestId, userId, JSON.stringify({ previousStatus: 'REJECTED', newStatus })]
    )

    await client.query('COMMIT')

    // Req 2.2: if still blocked, run full security integration; if clear, release and re-verify
    if (blockedLaptop) {
      await laptopClearanceIntegrationService.runSecurityCheck(requestId, studentUserId)
    } else {
      const blockedRequest = await pool.query(
        `SELECT blocked FROM clearance_requests WHERE id = $1`,
        [requestId]
      )
      if (blockedRequest.rows[0]?.blocked) {
        await laptopClearanceIntegrationService.releaseBlock(requestId, studentUserId, userId)
      }
    }

    // Return the updated request
    const updatedRes = await pool.query(
      `SELECT * FROM clearance_requests WHERE id = $1`,
      [requestId]
    )

    res.json({
      message: 'Clearance request reset successfully',
      request: updatedRes.rows[0],
    })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('RESET CLEARANCE ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  } finally {
    client.release()
  }
}

// ─── listDepartments — GET /api/clearance/departments ───────────────────────
// Requirements: 7.2, 10.0 (Officers only see their own office)
export const listDepartments = async (req, res) => {
  const { id: userId, role } = req.user
  try {
    let query
    let params = []

    if (role === 'ADMIN') {
      query = `SELECT id, code, name, description, "isActive", "orderIndex", "createdAt"
               FROM clearance_departments
               ORDER BY "orderIndex" ASC`
    } else {
      // Req 10: Only return departments assigned to this officer
      query = `SELECT cd.id, cd.code, cd.name, cd.description, cd."isActive", cd."orderIndex", cd."createdAt"
               FROM clearance_departments cd
               JOIN department_assignments da ON da."departmentId" = cd.id
               WHERE da."userId" = $1 AND cd."isActive" = true
               ORDER BY cd."orderIndex" ASC`
      params = [userId]
    }

    const result = await pool.query(query, params)
    res.json({ departments: result.rows })
  } catch (err) {
    console.error('LIST DEPARTMENTS ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── createDepartment — POST /api/clearance/departments ─────────────────────
// Requirements: 7.1
export const createDepartment = async (req, res) => {
  const { code, name, description, orderIndex } = req.body

  if (!code || !name) {
    return res.status(400).json({ message: 'code and name are required' })
  }

  try {
    const id = crypto.randomUUID()
    const result = await pool.query(
      `INSERT INTO clearance_departments (id, code, name, description, "orderIndex")
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, code, name, description, "isActive", "orderIndex", "createdAt"`,
      [id, code.trim(), name.trim(), description || null, orderIndex ?? 0]
    )
    res.status(201).json({ department: result.rows[0] })
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: `A department with code '${code}' already exists` })
    }
    console.error('CREATE DEPARTMENT ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── updateDepartment — PATCH /api/clearance/departments/:deptId ─────────────
// Requirements: 7.3
export const updateDepartment = async (req, res) => {
  const { deptId } = req.params
  const { name, description, isActive, orderIndex } = req.body

  const fields = []
  const params = []
  let idx = 1

  if (name !== undefined) {
    fields.push(`name = $${idx++}`)
    params.push(name.trim())
  }
  if (description !== undefined) {
    fields.push(`description = $${idx++}`)
    params.push(description)
  }
  if (isActive !== undefined) {
    fields.push(`"isActive" = $${idx++}`)
    params.push(isActive)
  }
  if (orderIndex !== undefined) {
    fields.push(`"orderIndex" = $${idx++}`)
    params.push(orderIndex)
  }

  if (fields.length === 0) {
    return res.status(400).json({ message: 'No updatable fields provided' })
  }

  params.push(deptId)

  try {
    const result = await pool.query(
      `UPDATE clearance_departments
       SET ${fields.join(', ')}
       WHERE id = $${idx}
       RETURNING id, code, name, description, "isActive", "orderIndex", "createdAt"`,
      params
    )
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Department not found' })
    }
    res.json({ department: result.rows[0] })
  } catch (err) {
    console.error('UPDATE DEPARTMENT ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── assignOfficer — POST /api/clearance/departments/:deptId/assign ──────────
// Requirements: 7.4
export const assignOfficer = async (req, res) => {
  const { deptId } = req.params
  const { userId } = req.body

  if (!userId) {
    return res.status(400).json({ message: 'userId is required' })
  }

  try {
    const id = crypto.randomUUID()
    const result = await pool.query(
      `INSERT INTO department_assignments (id, "departmentId", "userId")
       VALUES ($1, $2, $3)
       RETURNING id, "departmentId", "userId", "isApprover", "assignedAt"`,
      [id, deptId, userId]
    )
    res.status(201).json({ assignment: result.rows[0] })
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'This user is already assigned to the department' })
    }
    if (err.code === '23503') {
      return res.status(404).json({ message: 'Department or user not found' })
    }
    console.error('ASSIGN OFFICER ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── unassignOfficer — DELETE /api/clearance/departments/:deptId/assign/:userId
// Requirements: 7.5
export const unassignOfficer = async (req, res) => {
  const { deptId, userId } = req.params

  try {
    const result = await pool.query(
      `DELETE FROM department_assignments
       WHERE "departmentId" = $1 AND "userId" = $2
       RETURNING id`,
      [deptId, userId]
    )
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Assignment not found' })
    }
    res.json({ message: 'Officer unassigned successfully' })
  } catch (err) {
    console.error('UNASSIGN OFFICER ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── getAnalytics — GET /api/clearance/analytics ────────────────────────────
// Requirements: 8.1, 8.2, 8.3, 8.4
export const getAnalytics = async (req, res) => {
  const { dateFrom, dateTo } = req.query
  const { assignedDepartmentIds, role } = req.user

  // Build optional date range filter for ClearanceRequests
  // Req 8.3: restrict aggregates to requestedAt within dateFrom/dateTo if provided
  const dateConditions = []
  const dateParams = []
  let paramIdx = 1

  if (dateFrom) {
    dateConditions.push(`cr."requestedAt" >= $${paramIdx++}`)
    dateParams.push(new Date(dateFrom))
  }
  if (dateTo) {
    dateConditions.push(`cr."requestedAt" <= $${paramIdx++}`)
    dateParams.push(new Date(dateTo))
  }

  const dateWhereClause = dateConditions.length > 0
    ? `WHERE ${dateConditions.join(' AND ')}`
    : ''

  try {
    // Req 10.4: Tailor content based on role and department assignment
    // If officer, we restrict status counts to requests that have an approval for their department
    let statusCountsQuery = `
      SELECT cr.status, COUNT(*) AS count
      FROM clearance_requests cr
      ${dateWhereClause}
      GROUP BY cr.status
    `
    let statusCountsParams = [...dateParams]

    if (role !== 'ADMIN' && assignedDepartmentIds && assignedDepartmentIds.length > 0) {
      statusCountsQuery = `
        SELECT cr.status, COUNT(DISTINCT cr.id) AS count
        FROM clearance_requests cr
        JOIN clearance_approvals ca ON ca."requestId" = cr.id
        WHERE ca."departmentId" = ANY($${paramIdx})
        ${dateConditions.length > 0 ? `AND ${dateConditions.join(' AND ')}` : ''}
        GROUP BY cr.status
      `
      statusCountsParams.push(assignedDepartmentIds)
    }

    const statusCountsRes = await pool.query(statusCountsQuery, statusCountsParams)

    // Build a map of status → count (include all known statuses with 0 defaults)
    const statusCounts = {
      PENDING: 0,
      PARTIALLY_CLEARED: 0,
      CLEARED: 0,
      BLOCKED: 0,
      REJECTED: 0,
    }
    for (const row of statusCountsRes.rows) {
      statusCounts[row.status] = parseInt(row.count, 10)
    }

    // Req 8.2 & 10.4: per-department metrics (filtered for officers)
    let deptMetricsQuery = `
      SELECT
         cd.id AS "departmentId",
         cd.name AS "departmentName",
         cd.code AS "departmentCode",
         COUNT(ca.id) FILTER (WHERE ca.status IN ('APPROVED', 'REJECTED')) AS "totalProcessed",
         AVG(
           EXTRACT(EPOCH FROM (ca."actedAt" - cr."requestedAt")) / 3600.0
         ) FILTER (WHERE ca."actedAt" IS NOT NULL) AS "avgActionTimeHours",
         COUNT(ca.id) FILTER (WHERE ca.status = 'REJECTED') AS "rejectionCount"
       FROM clearance_departments cd
       LEFT JOIN clearance_approvals ca ON ca."departmentId" = cd.id
       LEFT JOIN clearance_requests cr ON cr.id = ca."requestId"
       WHERE cd."isActive" = true
         ${dateConditions.length > 0 ? `AND ${dateConditions.map((c, i) => c.replace('$', '$' + (i + 1))).join(' AND ')}` : ''}
         ${role !== 'ADMIN' && assignedDepartmentIds ? `AND cd.id = ANY($${paramIdx})` : ''}
       GROUP BY cd.id, cd.name, cd.code
       ORDER BY cd."orderIndex" ASC
    `

    const deptMetricsRes = await pool.query(deptMetricsQuery, statusCountsParams)

    const departmentMetrics = deptMetricsRes.rows.map(row => ({
      departmentId: row.departmentId,
      departmentName: row.departmentName,
      departmentCode: row.departmentCode,
      totalProcessed: parseInt(row.totalProcessed, 10) || 0,
      avgActionTimeHours: row.avgActionTimeHours !== null
        ? parseFloat(parseFloat(row.avgActionTimeHours).toFixed(2))
        : null,
      rejectionCount: parseInt(row.rejectionCount, 10) || 0,
    }))

    res.json({
      statusCounts,
      departmentMetrics,
      filters: {
        dateFrom: dateFrom || null,
        dateTo: dateTo || null,
      },
    })
  } catch (err) {
    console.error('GET ANALYTICS ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── listAllRequests — GET /api/clearance/requests (Admin) ──────────────────
// Returns all clearance requests with per-department approval status, supports
// filtering by dateFrom, dateTo, department, status, and pagination.
export const listAllRequests = async (req, res) => {
  const {
    dateFrom,
    dateTo,
    status: filterStatus,
    departmentId: filterDeptId,
    page: pageParam = '1',
    pageSize: pageSizeParam = '50',
  } = req.query
  const { assignedDepartmentIds, role } = req.user

  const page     = Math.max(1, parseInt(pageParam, 10) || 1)
  const pageSize = Math.max(1, parseInt(pageSizeParam, 10) || 50)
  const offset   = (page - 1) * pageSize

  const conditions = []
  const params = []
  let idx = 1

  if (filterStatus) {
    conditions.push(`cr.status = $${idx++}`)
    params.push(filterStatus)
  }
  if (dateFrom) {
    conditions.push(`cr."requestedAt" >= $${idx++}`)
    params.push(new Date(dateFrom))
  }
  if (dateTo) {
    conditions.push(`cr."requestedAt" <= $${idx++}`)
    params.push(new Date(dateTo))
  }

  // Req 10.4: If officer, restrict to requests involving their department
  if (role !== 'ADMIN' && assignedDepartmentIds && assignedDepartmentIds.length > 0) {
    conditions.push(`EXISTS (
      SELECT 1 FROM clearance_approvals ca_scope 
      WHERE ca_scope."requestId" = cr.id AND ca_scope."departmentId" = ANY($${idx++})
    )`)
    params.push(assignedDepartmentIds)
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  try {
    // Total count
    const countRes = await pool.query(
      `SELECT COUNT(*) AS total FROM clearance_requests cr ${whereClause}`,
      params
    )
    const total = parseInt(countRes.rows[0].total, 10)
    const totalPages = Math.ceil(total / pageSize)

    // Main query: one row per clearance request with student info
    const requestsRes = await pool.query(
      `SELECT
         cr.id,
         cr."studentId",
         cr."requestedAt",
         cr.status,
         cr.blocked,
         cr."academicYear",
         cr.semester,
         cr."requestType",
         s.name AS "studentName",
         ROUND(
           100.0 * COUNT(ca.id) FILTER (WHERE ca.status IN ('APPROVED','SKIPPED'))
           / NULLIF(COUNT(ca.id), 0)
         )::int AS "progressPercentage"
       FROM clearance_requests cr
       LEFT JOIN "Student" s ON s.id = cr."studentId"
       LEFT JOIN clearance_approvals ca ON ca."requestId" = cr.id
       ${whereClause}
       GROUP BY cr.id, s.name
       ORDER BY cr."requestedAt" DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, pageSize, offset]
    )

    // For each request, fetch per-department approval statuses
    const requestIds = requestsRes.rows.map(r => r.id)
    let approvalsByRequest = {}

    if (requestIds.length > 0) {
      const approvalsRes = await pool.query(
        `SELECT
           ca."requestId",
           cd.code AS "departmentCode",
           cd.name AS "departmentName",
           ca.status,
           ca."actedAt"
         FROM clearance_approvals ca
         JOIN clearance_departments cd ON cd.id = ca."departmentId"
         WHERE ca."requestId" = ANY($1)
         ORDER BY cd."orderIndex" ASC`,
        [requestIds]
      )
      for (const row of approvalsRes.rows) {
        if (!approvalsByRequest[row.requestId]) approvalsByRequest[row.requestId] = []
        approvalsByRequest[row.requestId].push(row)
      }
    }

    // Optionally filter by department (keep only requests that have an approval for that dept)
    let rows = requestsRes.rows.map(r => ({
      ...r,
      approvals: approvalsByRequest[r.id] || [],
    }))

    if (filterDeptId) {
      rows = rows.filter(r =>
        r.approvals.some(a => a.departmentCode === filterDeptId || a.departmentId === filterDeptId)
      )
    }

    res.json({
      data: rows,
      pagination: { total, page, pageSize, totalPages },
    })
  } catch (err) {
    console.error('LIST ALL REQUESTS ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── bulkInitiateAutoVerify — POST /api/clearance/auto-verify/bulk ───────────
// Requirements (auto-verification spec): Property 8 — Bulk Clearance Initiation
// Validates: Requirements 4.1, 4.2
//
// Accepts:
//   • JSON body:  { studentIds: string[], academicYear?, semester?, requestType? }
//   • CSV upload: multipart field "file" (.csv) with one student ID per line
//   • CSV inline: JSON body field "csv" with raw CSV text
//
// For each valid, non-duplicate student it:
//   1. Creates a clearance_request
//   2. Creates per-department clearance_approvals
//   3. Triggers auto-verification across all departments (Property 8 / Req 4.2)
export const bulkInitiateAutoVerify = async (req, res) => {
  if (req.user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Only admins can initiate bulk clearance' })
  }

  const adminUserId = req.user.id
  const { academicYear, semester, requestType = 'GRADUATION' } = req.body

  // ── 1. Parse student IDs from JSON, CSV file, or inline CSV ──────────────
  let rawIds = []

  if (req.file) {
    // Multipart CSV file upload
    const csvText = req.file.buffer.toString('utf8')
    rawIds = _parseCsvIds(csvText)
  } else if (req.body.studentIds) {
    // JSON body array
    const ids = req.body.studentIds
    if (!Array.isArray(ids)) {
      return res.status(400).json({ message: '"studentIds" must be an array' })
    }
    rawIds = ids.map(String)
  } else if (req.body.csv) {
    // Inline CSV text in body
    rawIds = _parseCsvIds(String(req.body.csv))
  } else {
    return res.status(400).json({
      message: 'Provide student IDs via "studentIds" array, a CSV "file" upload, or an inline "csv" field',
    })
  }

  // ── 2. Deduplicate + validate format ────────────────────────────────────
  const AASTU_ID_PATTERN = /^[A-Z]+\d+\/\d{2}$/i
  const seen = new Set()
  const validIds = []
  const invalidIds = []

  for (const id of rawIds) {
    const trimmed = id.trim()
    if (!trimmed) continue
    if (!AASTU_ID_PATTERN.test(trimmed)) {
      invalidIds.push({ id: trimmed, reason: 'INVALID_FORMAT' })
      continue
    }
    if (seen.has(trimmed)) continue
    seen.add(trimmed)
    validIds.push(trimmed)
  }

  if (validIds.length === 0) {
    return res.status(400).json({
      message: 'No valid student IDs found in the request',
      invalidIds,
    })
  }

  // ── 3. Pre-fetch active departments once ─────────────────────────────────
  const deptRes = await pool.query(
    `SELECT id, code, name FROM clearance_departments WHERE "isActive" = true ORDER BY "orderIndex" ASC`
  )
  const departments = deptRes.rows
  if (departments.length === 0) {
    return res.status(400).json({ message: 'No active clearance departments configured' })
  }

  // ── 4. Create tracked job and process in chunks of 100 ───────────────────
  const CHUNK_SIZE = 100
  const jobId = crypto.randomUUID()

  const results = {
    jobId,
    inputCount: rawIds.length,
    uniqueValidCount: validIds.length,
    createdRequestsCount: 0,
    skippedCount: invalidIds.length,
    failedCount: 0,
    invalidFormatCount: invalidIds.length,
    processedCount: 0,
    skipped: [...invalidIds.map((e) => ({ studentId: e.id, reason: e.reason }))],
    errors: [],
    createdRequestIds: [],
  }

  await createBulkJob({
    jobId,
    initiatedById: adminUserId,
    inputCount: results.inputCount,
    uniqueValidCount: results.uniqueValidCount,
    meta: { requestType, academicYear, semester },
  })

  const pendingVerification = []

  for (let i = 0; i < validIds.length; i += CHUNK_SIZE) {
    const chunk = validIds.slice(i, i + CHUNK_SIZE)
    await _processBulkChunk({
      chunk,
      requestType,
      academicYear: academicYear || null,
      semester: semester || null,
      adminUserId,
      results,
      pendingVerification,
    })
    results.processedCount = Math.min(i + chunk.length, validIds.length)
    await updateBulkJob(jobId, {
      processedCount: results.processedCount,
      createdRequestsCount: results.createdRequestsCount,
      skippedCount: results.skippedCount,
      failedCount: results.failedCount,
      invalidFormatCount: results.invalidFormatCount,
      errors: results.errors,
      skipped: results.skipped,
      createdRequestIds: results.createdRequestIds,
      phase: 'creating_requests',
    })
  }

  // ── 5. Background verification with job progress + completion report ───────
  ;(async () => {
    const VERIFY_CONCURRENCY = 5
    const queue = [...pendingVerification]
    let verificationProcessedCount = 0

    async function processNext() {
      while (queue.length > 0) {
        const { requestId, userId, blocked, studentId } = queue.shift()
        try {
          if (blocked) {
            await laptopClearanceIntegrationService.runSecurityCheck(requestId, userId)
          } else {
            await processRequestVerificationViaPool(requestId)
          }
        } catch (err) {
          results.errors.push({ requestId, studentId, error: err.message })
          results.failedCount++
        } finally {
          verificationProcessedCount++
          await updateBulkJob(jobId, {
            verificationProcessedCount,
            failedCount: results.failedCount,
            errors: results.errors,
            phase: 'verifying',
          })
        }
      }
    }

    const workers = Array.from({ length: VERIFY_CONCURRENCY }, processNext)
    await Promise.allSettled(workers)

    await completeBulkJob(jobId, {
      results: {
        inputCount: results.inputCount,
        uniqueValidCount: results.uniqueValidCount,
        invalidFormatCount: results.invalidFormatCount,
        createdRequestsCount: results.createdRequestsCount,
        skippedCount: results.skippedCount,
        failedCount: results.failedCount,
      },
      errors: results.errors,
      skipped: results.skipped,
      createdRequestIds: results.createdRequestIds,
      createdRequestsCount: results.createdRequestsCount,
      skippedCount: results.skippedCount,
      failedCount: results.failedCount,
      invalidFormatCount: results.invalidFormatCount,
      processedCount: results.processedCount,
      verificationProcessedCount,
    })
  })()

  res.status(201).json({
    message: `Bulk clearance initiated for ${results.createdRequestsCount} student(s). Track progress via jobId or WebSocket.`,
    jobId,
    stats: {
      inputCount: results.inputCount,
      uniqueValidCount: results.uniqueValidCount,
      invalidFormatCount: results.invalidFormatCount,
      createdRequestsCount: results.createdRequestsCount,
      skippedCount: results.skippedCount,
    },
    skipped: results.skipped,
    createdRequestIds: results.createdRequestIds,
  })
}

// ─── getBulkJobStatus — GET /api/clearance/auto-verify/job/:jobId ────────────
export const getBulkJobStatus = async (req, res) => {
  if (req.user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Only admins can view bulk job status' })
  }

  const { jobId } = req.params
  try {
    const job = await getBulkJob(jobId)
    if (!job) {
      return res.status(404).json({ message: 'Bulk job not found' })
    }
    res.json({ job })
  } catch (err) {
    console.error('GET BULK JOB ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── searchStudents — GET /api/clearance/students/search ─────────────────────
export const searchStudents = async (req, res) => {
  const { q, limit: limitParam = '50', offset: offsetParam = '0' } = req.query
  if (!q || String(q).trim().length < 1) {
    return res.status(400).json({ message: 'Query parameter "q" is required' })
  }

  const limit = Math.min(100, Math.max(1, parseInt(limitParam, 10) || 50))
  const offset = Math.max(0, parseInt(offsetParam, 10) || 0)

  try {
    const result = await searchStudentsInCentralDb(q, { limit, offset })
    res.json(result)
  } catch (err) {
    console.error('SEARCH STUDENTS ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Parse a block of CSV text into an array of trimmed strings */
function _parseCsvIds(text) {
  return text
    .split(/[\n,]+/)
    .map(s => s.trim())
    .filter(Boolean)
}

/** Process one chunk of student IDs via shared clearance visibility helper */
async function _processBulkChunk({
  chunk,
  requestType,
  academicYear,
  semester,
  adminUserId,
  results,
  pendingVerification,
}) {
  const existingRes = await pool.query(
    `SELECT s.id AS "studentId", u.id AS "userId"
     FROM "Student" s
     LEFT JOIN "User" u ON u."studentId" = s.id
     WHERE s.id = ANY($1)`,
    [chunk]
  )
  const existingMap = new Map(existingRes.rows.map((r) => [r.studentId, r.userId]))

  for (const id of chunk) {
    if (!existingMap.has(id)) {
      results.skipped.push({ studentId: id, reason: 'STUDENT_NOT_FOUND' })
      results.skippedCount++
    }
  }

  for (const [studentId, userId] of existingMap) {
    try {
      const outcome = await initiateClearanceForStudent({
        studentId,
        requestedById: userId || adminUserId,
        requestType,
        academicYear,
        semester,
        source: 'BULK_INITIATION',
        triggerVerification: false,
      })

      if (!outcome.created) {
        results.skipped.push({ studentId, reason: outcome.reason, requestId: outcome.requestId })
        results.skippedCount++
        continue
      }

      results.createdRequestsCount++
      results.createdRequestIds.push(outcome.requestId)
      pendingVerification.push({
        requestId: outcome.requestId,
        userId: userId || adminUserId,
        studentId,
        blocked: outcome.blocked,
      })
    } catch (err) {
      results.errors.push({ studentId, error: err.message })
      results.failedCount++
    }
  }
}

// ─── getCertificate — GET /api/clearance/certificate/:requestId ──────────────
// Requirements: 2.1, 2.2, 2.3, 2.4, 2.5
export const getCertificate = async (req, res) => {
  const { requestId } = req.params
  const { id: userId, role } = req.user

  // Fetch the clearance request
  const requestRes = await pool.query(
    `SELECT cr.id, cr.status, cr."certificateUrl", cr."studentId",
            s.id AS "studentDbId"
     FROM clearance_requests cr
     LEFT JOIN "Student" s ON s.id = cr."studentId"
     WHERE cr.id = $1`,
    [requestId]
  )

  // Req 2.2: 404 if not found
  if (requestRes.rows.length === 0) {
    return res.status(404).json({ message: 'Clearance request not found' })
  }

  const request = requestRes.rows[0]

  // Req 2.2: 404 if not CLEARED or certificateUrl is null
  if (request.status !== 'CLEARED' || !request.certificateUrl) {
    return res.status(404).json({ message: 'Certificate is not yet available for this request' })
  }

  // Req 2.3: STUDENT role may only download their own certificate
  if (role === 'STUDENT') {
    const userRes = await pool.query(
      `SELECT "studentId" FROM "User" WHERE id = $1`,
      [userId]
    )
    const ownStudentId = userRes.rows[0]?.studentId
    if (ownStudentId !== request.studentId) {
      return res.status(403).json({ message: 'You can only download your own clearance certificate' })
    }
  }
  // Req 2.4: ADMIN and Officer roles have no ownership restriction (handled by allowRoles in route)

  // Resolve the absolute file path from the stored relative URL
  const filePath = path.join(__dirname, '../../', request.certificateUrl)

  // Req 2.5: if file is missing on disk, attempt to regenerate
  if (!fs.existsSync(filePath)) {
    console.warn(`Certificate file missing for request ${requestId}, attempting regeneration`)

    const studentRes = await pool.query(
      `SELECT s.name AS "studentName", s.id AS "studentId", s.department,
              cr."requestedAt"
       FROM clearance_requests cr
       JOIN "Student" s ON s.id = cr."studentId"
       WHERE cr.id = $1`,
      [requestId]
    )

    if (studentRes.rows.length > 0) {
      const student = studentRes.rows[0]
      await certificateService.generateCertificate({
        requestId,
        studentName: student.studentName,
        studentId: student.studentId,
        department: student.department,
        completionDate: student.requestedAt,
      })
    }

    // If still missing after regeneration, return 404
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'Certificate file could not be generated' })
    }
  }

  // Req 2.1: serve the PDF with correct headers
  const downloadName = `clearance-certificate-${request.studentId}.pdf`
  res.download(filePath, downloadName, err => {
    if (err) {
      console.error('CERTIFICATE DOWNLOAD ERROR:', err)
      if (!res.headersSent) {
        res.status(500).json({ message: 'Error serving certificate file' })
      }
    }
  })
}

/**
 * GET /api/clearance/notifications/preferences
 */
export const getNotificationPreferencesHandler = async (req, res) => {
  try {
    const { getNotificationPreferences } = await import(
      '../services/verificationNotification.service.js'
    )
    const prefs = await getNotificationPreferences(req.user.id)
    res.json({ preferences: prefs })
  } catch (err) {
    console.error('GET NOTIFICATION PREFERENCES ERROR:', err)
    res.status(500).json({ message: 'Failed to load notification preferences' })
  }
}

/**
 * PUT /api/clearance/notifications/preferences
 * Body: { channel: 'IN_APP'|'EMAIL'|'SMS', enabled: boolean }
 */
export const updateNotificationPreferenceHandler = async (req, res) => {
  try {
    const { channel, enabled } = req.body
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ message: 'enabled must be a boolean' })
    }
    const { setNotificationPreference } = await import(
      '../services/verificationNotification.service.js'
    )
    const preferences = await setNotificationPreference(req.user.id, channel, enabled)
    res.json({ preferences })
  } catch (err) {
    if (err.statusCode === 400) {
      return res.status(400).json({ message: err.message })
    }
    console.error('UPDATE NOTIFICATION PREFERENCE ERROR:', err)
    res.status(500).json({ message: 'Failed to update notification preference' })
  }
}
