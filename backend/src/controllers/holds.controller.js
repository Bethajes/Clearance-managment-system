/**
 * Exception-Based Clearance: Holds Controller
 *
 * Business Rules:
 * - Every student starts as FULLY CLEARED by default (no holds = cleared)
 * - All students appear in every office queue; offices only act on exceptions
 * - Status is determined solely by active holds count (global)
 */

import pool from '../lib/db.js'
import crypto from 'crypto'
import { getIo } from '../lib/websocket.js'

const AASTU_STUDENT_ID_SQL_PATTERN = '^[A-Z]+[0-9]+/[0-9]{2}$'
const VALID_HOLD_TYPES = [
  'UNRETURNED_BOOK', 'UNPAID_FEE', 'MISSING_DOCUMENT', 'EQUIPMENT_NOT_RETURNED',
  'PROPERTY_DAMAGE', 'ACADEMIC_ISSUE', 'ICT_ASSET_ISSUE', 'OTHER',
]
const VALID_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']

function parseStudentYear(studentId) {
  const match = String(studentId || '').match(/\/(\d{2})$/)
  return match ? `Year 20${match[1]}` : null
}

function deriveStatusKey(activeHolds) {
  if (!activeHolds.length) return 'CLEARED'
  if (activeHolds.some((h) => h.resolutionStatus === 'PENDING_APPROVAL')) {
    return 'RESOLVED_WAITING'
  }
  const severities = activeHolds.map((h) => h.severity)
  if (severities.includes('CRITICAL')) return 'ESCALATED'
  if (severities.includes('HIGH')) return 'ON_HOLD'
  return 'UNDER_REVIEW'
}

async function getGlobalHoldStatus(studentId) {
  const holdsRes = await pool.query(
    `SELECT h.id, h."holdType", h.severity, h.reason, h."isActive", h."createdAt", h."resolvedAt",
            h."resolutionNote", h."resolutionStatus", h."resolutionSubmittedAt",
            h."expectedResolutionDate", h."departmentId", h."evidenceUrl", h."internalNotes",
            cd.name AS "departmentName", cd.code AS "departmentCode", u.name AS "placedByName"
     FROM clearance_holds h
     JOIN clearance_departments cd ON cd.id = h."departmentId"
     JOIN "User" u ON u.id = h."placedById"
     WHERE h."studentId" = $1
     ORDER BY h."isActive" DESC, h."createdAt" DESC`,
    [studentId]
  )
  const holds = holdsRes.rows
  const activeHolds = holds.filter((h) => h.isActive)
  const count = activeHolds.length
  const isFullyCleared = count === 0
  const statusKey = deriveStatusKey(activeHolds)
  const hasPendingApproval = activeHolds.some((h) => h.resolutionStatus === 'PENDING_APPROVAL')
  return {
    holds,
    activeHolds,
    activeHoldsCount: count,
    isFullyCleared,
    hasPendingApproval,
    statusKey,
    status: isFullyCleared ? 'FULLY_CLEARED' : 'CLEARANCE_HOLDS_DETECTED',
  }
}

async function writeHoldAuditLog({
  studentId, departmentId, holdId, performedById, action, reason,
  previousStatus, newStatus, ipAddress, meta,
}) {
  await pool.query(
    `INSERT INTO hold_audit_logs
       (id, "studentId", "departmentId", "holdId", "performedById", action, reason,
        "previousStatus", "newStatus", "ipAddress", meta)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [
      crypto.randomUUID(), studentId, departmentId || null, holdId || null,
      performedById, action, reason || null, previousStatus || null,
      newStatus || null, ipAddress || null, meta ? JSON.stringify(meta) : null,
    ]
  )
}

async function emitHoldUpdate(studentId, eventType = 'HOLD_UPDATED') {
  const io = getIo()
  if (!io) return
  try {
    const studentRes = await pool.query(`SELECT s.name, s.department FROM "Student" s WHERE s.id = $1`, [studentId])
    const studentName = studentRes.rows[0]?.name || studentId
    const global = await getGlobalHoldStatus(studentId)
    const activeHolds = global.activeHolds
    const hasCriticalHold = activeHolds.some((h) => h.severity === 'CRITICAL')

    const payload = {
      studentId,
      studentName,
      eventType,
      activeHolds: global.activeHoldsCount,
      activeHoldsCount: global.activeHoldsCount,
      isFullyCleared: global.isFullyCleared,
      hasCriticalHold,
      hasPendingApproval: global.hasPendingApproval,
      status: global.status,
      statusKey: global.statusKey,
      message: global.isFullyCleared
        ? 'Student has no pending obligations.'
        : global.hasPendingApproval
          ? 'Hold resolved — waiting department confirmation.'
          : 'Student has unresolved obligations and cannot receive final clearance.',
      recommendation: global.isFullyCleared
        ? 'APPROVE_EXIT'
        : global.hasPendingApproval
          ? 'RESOLVED_PENDING_CONFIRMATION'
          : hasCriticalHold ? 'DENY_EXIT' : 'REVIEW_REQUIRED',
      holds: activeHolds.map((h) => ({
        office: h.departmentName,
        departmentName: h.departmentName,
        holdType: h.holdType,
        reason: h.reason,
        severity: h.severity,
      })),
    }

    io.to(`clearance:${studentId}`).emit('clearance-update', payload)
    io.emit('clearance-update', payload)
  } catch (err) {
    console.error('EMIT HOLD UPDATE ERROR:', err)
  }
}

async function verifyDeptAccess(userId, role, departmentId) {
  if (role === 'ADMIN') return true
  const assignCheck = await pool.query(
    `SELECT id FROM department_assignments WHERE "departmentId" = $1 AND "userId" = $2`,
    [departmentId, userId]
  )
  return assignCheck.rows.length > 0
}

// ── GET /api/holds/student/:studentId ────────────────────────────────────────
export const getStudentHolds = async (req, res) => {
  let { studentId } = req.params
  if (studentId) studentId = decodeURIComponent(studentId)
  const { id: userId, role } = req.user

  try {
    if (role === 'STUDENT') {
      const userRes = await pool.query(`SELECT "studentId" FROM "User" WHERE id = $1`, [userId])
      if (userRes.rows[0]?.studentId !== studentId) {
        return res.status(403).json({ message: 'You can only view your own holds' })
      }
    }

    const studentRes = await pool.query(
      `SELECT id, name, email, photo, department FROM "Student" WHERE id = $1`,
      [studentId]
    )
    if (!studentRes.rows.length) {
      return res.status(404).json({ message: 'Student not found' })
    }
    const student = studentRes.rows[0]

    const global = await getGlobalHoldStatus(studentId)

    const departmentsRes = await pool.query(
      `SELECT id, code, name, "orderIndex" FROM clearance_departments WHERE "isActive" = true ORDER BY "orderIndex" ASC`
    )
    const holdsByDeptCode = {}
    global.activeHolds.forEach((h) => {
      if (!holdsByDeptCode[h.departmentCode]) holdsByDeptCode[h.departmentCode] = []
      holdsByDeptCode[h.departmentCode].push(h)
    })
    const departmentClearance = departmentsRes.rows.map((dept) => {
      const deptHolds = holdsByDeptCode[dept.code] || []
      let deptStatus = 'CLEARED'
      if (deptHolds.some((h) => h.resolutionStatus === 'PENDING_APPROVAL')) {
        deptStatus = 'RESOLVED_WAITING'
      } else if (deptHolds.length > 0) {
        deptStatus = 'HOLD'
      }
      return {
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        status: deptStatus,
        holds: deptHolds,
      }
    })

    const laptopRes = await pool.query(
      `SELECT l.id, l."serialNumber", l.brand, l.model, l."verificationStatus",
              l."isInCampus", l."registeredAt"
       FROM "Laptop" l
       JOIN "User" u ON l."ownerId" = u."id"
       WHERE u."studentId" = $1
       ORDER BY l."registeredAt" DESC LIMIT 1`,
      [studentId]
    )

    const notesRes = await pool.query(
      `SELECT n.id, n.note, n."createdAt", u.name AS "authorName", cd.name AS "officeName"
       FROM officer_student_notes n
       JOIN "User" u ON u.id = n."authorId"
       JOIN clearance_departments cd ON cd.id = n."departmentId"
       WHERE n."studentId" = $1
       ORDER BY n."createdAt" DESC LIMIT 20`,
      [studentId]
    )

    const auditRes = await pool.query(
      `SELECT a.id, a.action, a.reason, a."previousStatus", a."newStatus", a."createdAt",
              u.name AS "officerName", cd.name AS "officeName"
       FROM hold_audit_logs a
       JOIN "User" u ON u.id = a."performedById"
       LEFT JOIN clearance_departments cd ON cd.id = a."departmentId"
       WHERE a."studentId" = $1
       ORDER BY a."createdAt" DESC LIMIT 50`,
      [studentId]
    )

    const timeline = [
      ...global.holds.flatMap((h) => {
        const entries = [{
          id: h.id,
          type: h.isActive ? 'HOLD_CREATED' : 'HOLD_REMOVED',
          date: h.isActive ? h.createdAt : (h.resolvedAt || h.createdAt),
          title: h.isActive ? `${h.departmentName} Hold Created` : `${h.departmentName} Approved Resolution`,
          reason: h.isActive ? h.reason : (h.resolutionNote || h.reason),
          officer: h.placedByName,
          office: h.departmentName,
          holdType: h.holdType,
          severity: h.severity,
        }]
        if (h.resolutionSubmittedAt) {
          entries.push({
            id: `${h.id}-submitted`,
            type: 'RESOLUTION_SUBMITTED',
            date: h.resolutionSubmittedAt,
            title: 'Resolution Submitted',
            reason: h.resolutionNote || 'Issue resolved by student',
            office: h.departmentName,
          })
        }
        return entries
      }),
      ...auditRes.rows.filter((a) => a.action === 'NOTE_ADDED').map((a) => ({
        id: a.id,
        type: 'NOTE_ADDED',
        date: a.createdAt,
        title: 'Officer Note',
        reason: a.reason,
        officer: a.officerName,
        office: a.officeName,
      })),
    ].sort((a, b) => new Date(b.date) - new Date(a.date))

    res.json({
      studentId,
      student: {
        ...student,
        studentName: student.name,
        year: parseStudentYear(studentId),
        program: student.department,
      },
      isFullyCleared: global.isFullyCleared,
      activeHoldsCount: global.activeHoldsCount,
      hasPendingApproval: global.hasPendingApproval,
      statusKey: global.statusKey,
      status: global.status,
      departmentClearance,
      laptop: laptopRes.rows[0] || null,
      holds: global.holds,
      activeHolds: global.activeHolds,
      notes: notesRes.rows,
      timeline,
      auditLogs: auditRes.rows,
    })
  } catch (err) {
    console.error('GET STUDENT HOLDS ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ── POST /api/holds ──────────────────────────────────────────────────────────
export const placeHold = async (req, res) => {
  const {
    studentId, departmentId, holdType = 'OTHER', severity = 'MEDIUM',
    reason, expectedResolutionDate, evidenceUrl, internalNotes,
  } = req.body
  const { id: userId, role } = req.user
  const ipAddress = req.ip || req.headers['x-forwarded-for'] || null

  if (!studentId || !departmentId || !reason?.trim()) {
    return res.status(400).json({ message: 'studentId, departmentId, and reason are required' })
  }
  if (!VALID_HOLD_TYPES.includes(holdType)) {
    return res.status(400).json({ message: `Invalid holdType. Must be one of: ${VALID_HOLD_TYPES.join(', ')}` })
  }
  if (!VALID_SEVERITIES.includes(severity)) {
    return res.status(400).json({ message: `Invalid severity. Must be one of: ${VALID_SEVERITIES.join(', ')}` })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const studentCheck = await client.query(`SELECT id FROM "Student" WHERE id = $1`, [studentId])
    if (!studentCheck.rows.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ message: 'Student not found' })
    }

    const deptCheck = await client.query(
      `SELECT id, name FROM clearance_departments WHERE id = $1 AND "isActive" = true`,
      [departmentId]
    )
    if (!deptCheck.rows.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ message: 'Department not found or inactive' })
    }

    if (!(await verifyDeptAccess(userId, role, departmentId))) {
      await client.query('ROLLBACK')
      return res.status(403).json({ message: 'You are not assigned to this department' })
    }

    const before = await getGlobalHoldStatus(studentId)
    const holdId = crypto.randomUUID()
    const holdRes = await client.query(
      `INSERT INTO clearance_holds
         (id, "studentId", "departmentId", "placedById", "holdType", severity, reason,
          "expectedResolutionDate", "evidenceUrl", "internalNotes")
       VALUES ($1, $2, $3, $4, $5::"HoldType", $6::"HoldSeverity", $7, $8, $9, $10)
       RETURNING *`,
      [
        holdId, studentId, departmentId, userId, holdType, severity,
        reason.trim(), expectedResolutionDate ? new Date(expectedResolutionDate) : null,
        evidenceUrl || null, internalNotes?.trim() || null,
      ]
    )

    const after = await getGlobalHoldStatus(studentId)

    await client.query(
      `INSERT INTO "Notification" (id, type, title, body, "studentId")
       VALUES ($1, 'CLEARANCE_HOLD', $2, $3, $4)`,
      [
        crypto.randomUUID(),
        'Clearance Hold Placed',
        `${deptCheck.rows[0].name} placed a hold on your clearance: ${reason.trim()}`,
        studentId,
      ]
    )

    if (severity === 'HIGH' || severity === 'CRITICAL') {
      await client.query(
        `INSERT INTO "Notification" (id, type, title, body, "studentId")
         VALUES ($1, 'ADMIN_ALERT', $2, $3, $4)`,
        [
          crypto.randomUUID(),
          'High Severity Hold Created',
          `${deptCheck.rows[0].name} created a ${severity} hold for ${studentId}: ${reason.trim()}`,
          studentId,
        ]
      )
    }

    await client.query('COMMIT')

    await writeHoldAuditLog({
      studentId, departmentId, holdId, performedById: userId, action: 'HOLD_PLACED',
      reason: reason.trim(), previousStatus: before.statusKey, newStatus: after.statusKey,
      ipAddress, meta: { holdType, severity },
    })

    emitHoldUpdate(studentId, 'HOLD_PLACED')

    res.status(201).json({ message: 'Hold placed successfully', hold: holdRes.rows[0] })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('PLACE HOLD ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  } finally {
    client.release()
  }
}

// ── DELETE /api/holds/:holdId ────────────────────────────────────────────────
export const removeHold = async (req, res) => {
  const { holdId } = req.params
  const { resolutionNote } = req.body
  const { id: userId, role } = req.user
  const ipAddress = req.ip || req.headers['x-forwarded-for'] || null

  try {
    const holdCheck = await pool.query(
      `SELECT h.*, cd.name AS "departmentName"
       FROM clearance_holds h
       JOIN clearance_departments cd ON cd.id = h."departmentId"
       WHERE h.id = $1`,
      [holdId]
    )
    if (!holdCheck.rows.length) return res.status(404).json({ message: 'Hold not found' })
    const hold = holdCheck.rows[0]

    if (!hold.isActive) return res.status(409).json({ message: 'This hold has already been resolved' })

    if (!(await verifyDeptAccess(userId, role, hold.departmentId))) {
      return res.status(403).json({ message: 'You are not assigned to the department that placed this hold' })
    }

    const before = await getGlobalHoldStatus(hold.studentId)

    const updatedHold = await pool.query(
      `UPDATE clearance_holds
       SET "isActive" = false, "resolvedAt" = NOW(), "resolvedById" = $1,
           "resolutionNote" = $2, "updatedAt" = NOW()
       WHERE id = $3 RETURNING *`,
      [userId, resolutionNote?.trim() || null, holdId]
    )

    const after = await getGlobalHoldStatus(hold.studentId)

    await pool.query(
      `INSERT INTO "Notification" (id, type, title, body, "studentId")
       VALUES ($1, 'CLEARANCE_HOLD_REMOVED', $2, $3, $4)`,
      [
        crypto.randomUUID(),
        'Hold Removed',
        `${hold.departmentName} removed your hold.${resolutionNote ? ` Note: ${resolutionNote.trim()}` : ''}`,
        hold.studentId,
      ]
    )

    await writeHoldAuditLog({
      studentId: hold.studentId, departmentId: hold.departmentId, holdId,
      performedById: userId, action: 'HOLD_REMOVED',
      reason: resolutionNote?.trim() || hold.reason,
      previousStatus: before.statusKey, newStatus: after.statusKey,
      ipAddress, meta: { holdType: hold.holdType },
    })

    emitHoldUpdate(hold.studentId, 'HOLD_REMOVED')

    res.json({ message: 'Hold removed successfully', hold: updatedHold.rows[0] })
  } catch (err) {
    console.error('REMOVE HOLD ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ── POST /api/holds/:holdId/mark-resolved ────────────────────────────────────
export const markHoldResolved = async (req, res) => {
  const { holdId } = req.params
  const { resolutionNote } = req.body
  const { id: userId, role } = req.user
  const ipAddress = req.ip || req.headers['x-forwarded-for'] || null

  if (!resolutionNote?.trim()) {
    return res.status(400).json({ message: 'resolutionNote is required' })
  }

  try {
    const holdCheck = await pool.query(
      `SELECT h.*, cd.name AS "departmentName"
       FROM clearance_holds h
       JOIN clearance_departments cd ON cd.id = h."departmentId"
       WHERE h.id = $1`,
      [holdId]
    )
    if (!holdCheck.rows.length) return res.status(404).json({ message: 'Hold not found' })
    const hold = holdCheck.rows[0]

    if (!hold.isActive) return res.status(409).json({ message: 'This hold has already been resolved' })
    if (hold.resolutionStatus === 'PENDING_APPROVAL') {
      return res.status(409).json({ message: 'Resolution is already pending approval' })
    }

    if (!(await verifyDeptAccess(userId, role, hold.departmentId))) {
      return res.status(403).json({ message: 'You are not assigned to the department that placed this hold' })
    }

    const before = await getGlobalHoldStatus(hold.studentId)

    await pool.query(
      `UPDATE clearance_holds
       SET "resolutionStatus" = 'PENDING_APPROVAL'::"HoldResolutionStatus",
           "resolutionNote" = $1, "resolutionSubmittedAt" = NOW(), "updatedAt" = NOW()
       WHERE id = $2`,
      [resolutionNote.trim(), holdId]
    )

    const after = await getGlobalHoldStatus(hold.studentId)

    await pool.query(
      `INSERT INTO "Notification" (id, type, title, body, "studentId")
       VALUES ($1, 'CLEARANCE_HOLD', $2, $3, $4)`,
      [
        crypto.randomUUID(),
        'Resolution Submitted',
        `${hold.departmentName} marked your hold as resolved. Awaiting final approval.`,
        hold.studentId,
      ]
    )

    await writeHoldAuditLog({
      studentId: hold.studentId, departmentId: hold.departmentId, holdId,
      performedById: userId, action: 'RESOLUTION_SUBMITTED',
      reason: resolutionNote.trim(),
      previousStatus: before.statusKey, newStatus: after.statusKey,
      ipAddress,
    })

    emitHoldUpdate(hold.studentId, 'RESOLUTION_SUBMITTED')

    res.json({ message: 'Hold marked as resolved — awaiting approval' })
  } catch (err) {
    console.error('MARK HOLD RESOLVED ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ── POST /api/holds/:holdId/approve-resolution ───────────────────────────────
export const approveHoldResolution = async (req, res) => {
  const { holdId } = req.params
  const { approvalNote } = req.body
  const { id: userId, role } = req.user
  const ipAddress = req.ip || req.headers['x-forwarded-for'] || null

  try {
    const holdCheck = await pool.query(
      `SELECT h.*, cd.name AS "departmentName"
       FROM clearance_holds h
       JOIN clearance_departments cd ON cd.id = h."departmentId"
       WHERE h.id = $1`,
      [holdId]
    )
    if (!holdCheck.rows.length) return res.status(404).json({ message: 'Hold not found' })
    const hold = holdCheck.rows[0]

    if (!hold.isActive) return res.status(409).json({ message: 'This hold has already been approved' })
    if (hold.resolutionStatus !== 'PENDING_APPROVAL') {
      return res.status(409).json({ message: 'Hold must be marked resolved before approval' })
    }

    if (!(await verifyDeptAccess(userId, role, hold.departmentId))) {
      return res.status(403).json({ message: 'You are not assigned to the department that placed this hold' })
    }

    const before = await getGlobalHoldStatus(hold.studentId)

    const updatedHold = await pool.query(
      `UPDATE clearance_holds
       SET "isActive" = false, "resolvedAt" = NOW(), "resolvedById" = $1,
           "resolutionStatus" = 'NONE'::"HoldResolutionStatus",
           "resolutionNote" = COALESCE($2, "resolutionNote"),
           "updatedAt" = NOW()
       WHERE id = $3 RETURNING *`,
      [userId, approvalNote?.trim() || null, holdId]
    )

    const after = await getGlobalHoldStatus(hold.studentId)

    await pool.query(
      `INSERT INTO "Notification" (id, type, title, body, "studentId")
       VALUES ($1, 'CLEARANCE_HOLD_REMOVED', $2, $3, $4)`,
      [
        crypto.randomUUID(),
        'Clearance Restored',
        `${hold.departmentName} approved your resolution. Your clearance has been restored.`,
        hold.studentId,
      ]
    )

    await writeHoldAuditLog({
      studentId: hold.studentId, departmentId: hold.departmentId, holdId,
      performedById: userId, action: 'RESOLUTION_APPROVED',
      reason: approvalNote?.trim() || hold.resolutionNote,
      previousStatus: before.statusKey, newStatus: after.statusKey,
      ipAddress,
    })

    emitHoldUpdate(hold.studentId, 'RESOLUTION_APPROVED')

    res.json({ message: 'Resolution approved — student clearance restored', hold: updatedHold.rows[0] })
  } catch (err) {
    console.error('APPROVE HOLD RESOLUTION ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ── PATCH /api/holds/:holdId ─────────────────────────────────────────────────
export const updateHold = async (req, res) => {
  const { holdId } = req.params
  const { holdType, severity, reason, expectedResolutionDate, internalNotes } = req.body
  const { id: userId, role } = req.user
  const ipAddress = req.ip || req.headers['x-forwarded-for'] || null

  try {
    const holdCheck = await pool.query(`SELECT * FROM clearance_holds WHERE id = $1`, [holdId])
    if (!holdCheck.rows.length) return res.status(404).json({ message: 'Hold not found' })
    const hold = holdCheck.rows[0]

    if (!hold.isActive) return res.status(409).json({ message: 'Cannot edit a resolved hold' })

    if (!(await verifyDeptAccess(userId, role, hold.departmentId))) {
      return res.status(403).json({ message: 'You are not assigned to this department' })
    }

    if (holdType && !VALID_HOLD_TYPES.includes(holdType)) {
      return res.status(400).json({ message: 'Invalid holdType' })
    }
    if (severity && !VALID_SEVERITIES.includes(severity)) {
      return res.status(400).json({ message: 'Invalid severity' })
    }

    const updated = await pool.query(
      `UPDATE clearance_holds
       SET "holdType" = COALESCE($1::"HoldType", "holdType"),
           severity = COALESCE($2::"HoldSeverity", severity),
           reason = COALESCE($3, reason),
           "expectedResolutionDate" = COALESCE($4, "expectedResolutionDate"),
           "internalNotes" = COALESCE($5, "internalNotes"),
           "updatedAt" = NOW()
       WHERE id = $6 RETURNING *`,
      [
        holdType || null, severity || null, reason?.trim() || null,
        expectedResolutionDate ? new Date(expectedResolutionDate) : null,
        internalNotes?.trim() ?? null, holdId,
      ]
    )

    await writeHoldAuditLog({
      studentId: hold.studentId, departmentId: hold.departmentId, holdId,
      performedById: userId, action: 'HOLD_UPDATED',
      reason: reason?.trim() || 'Hold details updated', ipAddress,
    })

    emitHoldUpdate(hold.studentId, 'HOLD_UPDATED')

    res.json({ message: 'Hold updated', hold: updated.rows[0] })
  } catch (err) {
    console.error('UPDATE HOLD ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ── POST /api/holds/notes ────────────────────────────────────────────────────
export const addOfficerNote = async (req, res) => {
  const { studentId, departmentId, note } = req.body
  const { id: userId, role } = req.user
  const ipAddress = req.ip || req.headers['x-forwarded-for'] || null

  if (!studentId || !departmentId || !note?.trim()) {
    return res.status(400).json({ message: 'studentId, departmentId, and note are required' })
  }

  try {
    if (!(await verifyDeptAccess(userId, role, departmentId))) {
      return res.status(403).json({ message: 'You are not assigned to this department' })
    }

    const noteId = crypto.randomUUID()
    await pool.query(
      `INSERT INTO officer_student_notes (id, "studentId", "departmentId", "authorId", note)
       VALUES ($1, $2, $3, $4, $5)`,
      [noteId, studentId, departmentId, userId, note.trim()]
    )

    await writeHoldAuditLog({
      studentId, departmentId, performedById: userId, action: 'NOTE_ADDED',
      reason: note.trim(), ipAddress,
    })

    res.status(201).json({ message: 'Note added', noteId })
  } catch (err) {
    console.error('ADD OFFICER NOTE ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ── POST /api/holds/bulk ─────────────────────────────────────────────────────
export const bulkHoldAction = async (req, res) => {
  const { action, studentIds, departmentId, holdType, severity, reason, resolutionNote } = req.body
  const { id: userId, role } = req.user

  if (!Array.isArray(studentIds) || !studentIds.length || !action || !departmentId) {
    return res.status(400).json({ message: 'action, studentIds, and departmentId are required' })
  }

  if (!(await verifyDeptAccess(userId, role, departmentId))) {
    return res.status(403).json({ message: 'You are not assigned to this department' })
  }

  const results = { success: [], failed: [] }

  for (const studentId of studentIds) {
    try {
      if (action === 'PLACE_HOLD') {
        if (!reason?.trim()) throw new Error('reason required for bulk place')
        const holdId = crypto.randomUUID()
        await pool.query(
          `INSERT INTO clearance_holds
             (id, "studentId", "departmentId", "placedById", "holdType", severity, reason)
           VALUES ($1,$2,$3,$4,$5::"HoldType",$6::"HoldSeverity",$7)`,
          [holdId, studentId, departmentId, userId, holdType || 'OTHER', severity || 'MEDIUM', reason.trim()]
        )
        await writeHoldAuditLog({
          studentId, departmentId, holdId, performedById: userId, action: 'HOLD_PLACED',
          reason: reason.trim(), previousStatus: 'CLEARED', newStatus: 'ON_HOLD',
        })
        emitHoldUpdate(studentId, 'HOLD_PLACED')
        results.success.push(studentId)
      } else if (action === 'REMOVE_HOLD') {
        const activeRes = await pool.query(
          `SELECT id FROM clearance_holds
           WHERE "studentId" = $1 AND "departmentId" = $2 AND "isActive" = true`,
          [studentId, departmentId]
        )
        for (const row of activeRes.rows) {
          await pool.query(
            `UPDATE clearance_holds SET "isActive" = false, "resolvedAt" = NOW(),
             "resolvedById" = $1, "resolutionNote" = $2, "updatedAt" = NOW() WHERE id = $3`,
            [userId, resolutionNote?.trim() || 'Bulk resolution', row.id]
          )
        }
        if (activeRes.rows.length) {
          await writeHoldAuditLog({
            studentId, departmentId, performedById: userId, action: 'HOLD_REMOVED',
            reason: resolutionNote?.trim() || 'Bulk resolution',
          })
          emitHoldUpdate(studentId, 'HOLD_REMOVED')
        }
        results.success.push(studentId)
      } else if (action === 'MARK_RESOLVED') {
        if (!resolutionNote?.trim()) throw new Error('resolutionNote required')
        const activeRes = await pool.query(
          `SELECT id FROM clearance_holds
           WHERE "studentId" = $1 AND "departmentId" = $2 AND "isActive" = true
           AND "resolutionStatus" = 'NONE'::"HoldResolutionStatus"`,
          [studentId, departmentId]
        )
        for (const row of activeRes.rows) {
          await pool.query(
            `UPDATE clearance_holds SET "resolutionStatus" = 'PENDING_APPROVAL'::"HoldResolutionStatus",
             "resolutionNote" = $1, "resolutionSubmittedAt" = NOW(), "updatedAt" = NOW() WHERE id = $2`,
            [resolutionNote.trim(), row.id]
          )
        }
        if (activeRes.rows.length) {
          await writeHoldAuditLog({
            studentId, departmentId, performedById: userId, action: 'RESOLUTION_SUBMITTED',
            reason: resolutionNote.trim(),
          })
          emitHoldUpdate(studentId, 'RESOLUTION_SUBMITTED')
        }
        results.success.push(studentId)
      } else if (action === 'APPROVE_RESOLUTION') {
        const pendingRes = await pool.query(
          `SELECT id FROM clearance_holds
           WHERE "studentId" = $1 AND "departmentId" = $2 AND "isActive" = true
           AND "resolutionStatus" = 'PENDING_APPROVAL'::"HoldResolutionStatus"`,
          [studentId, departmentId]
        )
        for (const row of pendingRes.rows) {
          await pool.query(
            `UPDATE clearance_holds SET "isActive" = false, "resolvedAt" = NOW(),
             "resolvedById" = $1, "resolutionStatus" = 'NONE'::"HoldResolutionStatus",
             "updatedAt" = NOW() WHERE id = $2`,
            [userId, row.id]
          )
        }
        if (pendingRes.rows.length) {
          await writeHoldAuditLog({
            studentId, departmentId, performedById: userId, action: 'RESOLUTION_APPROVED',
            reason: resolutionNote?.trim() || 'Bulk approval',
          })
          emitHoldUpdate(studentId, 'RESOLUTION_APPROVED')
        }
        results.success.push(studentId)
      } else if (action === 'ADD_NOTE') {
        if (!reason?.trim()) throw new Error('note text required')
        await pool.query(
          `INSERT INTO officer_student_notes (id, "studentId", "departmentId", "authorId", note)
           VALUES ($1,$2,$3,$4,$5)`,
          [crypto.randomUUID(), studentId, departmentId, userId, reason.trim()]
        )
        results.success.push(studentId)
      } else {
        throw new Error('Unknown bulk action')
      }
    } catch (err) {
      results.failed.push({ studentId, error: err.message })
    }
  }

  res.json({ message: 'Bulk operation completed', results })
}

// ── POST /api/holds/evidence ─────────────────────────────────────────────────
export const uploadHoldEvidence = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'No file uploaded' })
  res.status(201).json({ evidenceUrl: `/uploads/hold-evidence/${req.file.filename}` })
}

// ── GET /api/holds/department/:deptId ────────────────────────────────────────
// All students with global clearance status + department holds
export const getDepartmentHoldsQueue = async (req, res) => {
  const { deptId } = req.params
  const {
    search, severity: severityFilter, status: statusFilter,
    page: pageParam = '1', pageSize: pageSizeParam = '20',
  } = req.query
  const { id: userId, role } = req.user

  const page = Math.max(1, parseInt(pageParam, 10) || 1)
  const pageSize = Math.max(1, Math.min(100, parseInt(pageSizeParam, 10) || 20))
  const offset = (page - 1) * pageSize

  const deptRes = await pool.query(
    `SELECT id, name FROM clearance_departments WHERE id = $1 AND "isActive" = true`,
    [deptId]
  )
  if (!deptRes.rows.length) {
    return res.status(404).json({ message: 'Department not found or inactive' })
  }

  if (!(await verifyDeptAccess(userId, role, deptId))) {
    return res.status(403).json({ message: 'You are not assigned to this department' })
  }

  const conditions = [`s.id ~* $1`]
  const params = [AASTU_STUDENT_ID_SQL_PATTERN]
  let idx = 2

  if (search) {
    conditions.push(`(s.name ILIKE $${idx} OR s.id ILIKE $${idx} OR s.department ILIKE $${idx})`)
    params.push(`%${search}%`)
    idx++
  }

  if (statusFilter === 'cleared') {
    conditions.push(`NOT EXISTS (
      SELECT 1 FROM clearance_holds gh WHERE gh."studentId" = s.id AND gh."isActive" = true
    )`)
  } else if (statusFilter === 'on_hold') {
    conditions.push(`EXISTS (
      SELECT 1 FROM clearance_holds gh WHERE gh."studentId" = s.id AND gh."isActive" = true
    )`)
  } else if (statusFilter === 'high_severity') {
    conditions.push(`EXISTS (
      SELECT 1 FROM clearance_holds gh
      WHERE gh."studentId" = s.id AND gh."isActive" = true
      AND gh.severity IN ('HIGH','CRITICAL')
    )`)
  } else if (statusFilter === 'recently_updated') {
    conditions.push(`EXISTS (
      SELECT 1 FROM clearance_holds gh
      WHERE gh."studentId" = s.id
      AND gh."updatedAt" >= NOW() - INTERVAL '7 days'
    )`)
  } else if (statusFilter === 'resolved_waiting') {
    conditions.push(`EXISTS (
      SELECT 1 FROM clearance_holds gh
      WHERE gh."studentId" = s.id AND gh."isActive" = true
      AND gh."resolutionStatus" = 'PENDING_APPROVAL'::"HoldResolutionStatus"
    )`)
  }

  if (severityFilter) {
    conditions.push(`EXISTS (
      SELECT 1 FROM clearance_holds gh
      WHERE gh."studentId" = s.id AND gh."departmentId" = $${idx}
      AND gh."isActive" = true AND gh.severity = $${idx + 1}::"HoldSeverity"
    )`)
    params.push(deptId, severityFilter)
    idx += 2
  }

  const whereClause = conditions.join(' AND ')

  try {
    const statsRes = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM "Student" WHERE id ~* $1) AS "totalStudents",
         (SELECT COUNT(*) FROM "Student" s2 WHERE s2.id ~* $1 AND NOT EXISTS (
           SELECT 1 FROM clearance_holds gh WHERE gh."studentId" = s2.id AND gh."isActive" = true
         )) AS "fullyCleared",
         (SELECT COUNT(DISTINCT gh."studentId") FROM clearance_holds gh
          WHERE gh."isActive" = true) AS "studentsOnHold",
         (SELECT COUNT(*) FROM clearance_holds gh
          WHERE gh."isActive" = true AND gh.severity IN ('HIGH','CRITICAL')) AS "highSeverityHolds",
         (SELECT COUNT(*) FROM clearance_holds gh
          WHERE gh."departmentId" = $2 AND gh."createdAt"::date = CURRENT_DATE) AS "holdsToday",
         (SELECT COUNT(DISTINCT gh."studentId") FROM clearance_holds gh
          WHERE gh."isActive" = true
          AND gh."resolutionStatus" = 'PENDING_APPROVAL'::"HoldResolutionStatus") AS "resolvedWaiting"`,
      [AASTU_STUDENT_ID_SQL_PATTERN, deptId]
    )
    const stats = statsRes.rows[0]

    const countRes = await pool.query(
      `SELECT COUNT(*) AS total FROM "Student" s WHERE ${whereClause}`,
      params
    )
    const total = parseInt(countRes.rows[0].total, 10)
    const totalPages = Math.ceil(total / pageSize)

    const queueRes = await pool.query(
      `SELECT
         s.id AS "studentId",
         s.name AS "studentName",
         s.email,
         s.photo,
         s.department,
         (SELECT COUNT(*)::int FROM clearance_holds gh
          WHERE gh."studentId" = s.id AND gh."isActive" = true) AS "activeHoldsCount",
         (SELECT COUNT(*)::int FROM clearance_holds dh
          WHERE dh."studentId" = s.id AND dh."departmentId" = $${idx} AND dh."isActive" = true) AS "deptHoldsCount",
         (SELECT COUNT(*)::int FROM clearance_holds dh
          WHERE dh."studentId" = s.id AND dh."departmentId" = $${idx} AND dh."isActive" = true
          AND dh."resolutionStatus" = 'PENDING_APPROVAL'::"HoldResolutionStatus") AS "deptPendingCount",
         (SELECT MAX(gh."updatedAt") FROM clearance_holds gh WHERE gh."studentId" = s.id) AS "lastUpdated",
         COALESCE(
           (SELECT json_agg(json_build_object(
             'holdId', dh.id, 'holdType', dh."holdType", 'severity', dh.severity,
             'reason', dh.reason, 'isActive', dh."isActive", 'createdAt', dh."createdAt",
             'resolvedAt', dh."resolvedAt", 'resolutionStatus', dh."resolutionStatus",
             'resolutionNote', dh."resolutionNote", 'departmentName', cd2.name
           ) ORDER BY dh."isActive" DESC, dh."createdAt" DESC)
           FROM clearance_holds dh
           JOIN clearance_departments cd2 ON cd2.id = dh."departmentId"
           WHERE dh."studentId" = s.id AND dh."departmentId" = $${idx}),
           '[]'::json
         ) AS "deptHolds",
         COALESCE(
           (SELECT json_agg(json_build_object(
             'holdId', gh.id, 'holdType', gh."holdType", 'severity', gh.severity,
             'reason', gh.reason, 'isActive', gh."isActive", 'resolutionStatus', gh."resolutionStatus",
             'departmentName', cd3.name
           ) ORDER BY gh."createdAt" DESC)
           FROM clearance_holds gh
           JOIN clearance_departments cd3 ON cd3.id = gh."departmentId"
           WHERE gh."studentId" = s.id AND gh."isActive" = true),
           '[]'::json
         ) AS "globalActiveHolds"
       FROM "Student" s
       WHERE ${whereClause}
       ORDER BY
         (SELECT COUNT(*) FROM clearance_holds gh WHERE gh."studentId" = s.id AND gh."isActive" = true) DESC,
         s.name ASC
       LIMIT $${idx + 1} OFFSET $${idx + 2}`,
      [...params, deptId, pageSize, offset]
    )

    const data = queueRes.rows.map((row) => {
      const globalHolds = Array.isArray(row.globalActiveHolds) ? row.globalActiveHolds : []
      const deptHolds = Array.isArray(row.deptHolds) ? row.deptHolds : []
      const count = parseInt(row.activeHoldsCount ?? 0, 10)
      const statusKey = deriveStatusKey(globalHolds.map((h) => ({
        ...h,
        resolutionStatus: h.resolutionStatus || 'NONE',
      })))
      const hasPendingApproval = globalHolds.some((h) => h.resolutionStatus === 'PENDING_APPROVAL')
      const deptPendingCount = deptHolds.filter(
        (h) => h.isActive !== false && h.resolutionStatus === 'PENDING_APPROVAL'
      ).length
      return {
        ...row,
        holds: deptHolds,
        globalActiveHolds: globalHolds,
        statusKey,
        hasPendingApproval,
        deptPendingCount,
        year: parseStudentYear(row.studentId),
        program: row.department,
      }
    })

    res.json({
      department: deptRes.rows[0],
      stats: {
        totalStudents: parseInt(stats.totalStudents ?? '0', 10),
        fullyCleared: parseInt(stats.fullyCleared ?? '0', 10),
        studentsOnHold: parseInt(stats.studentsOnHold ?? '0', 10),
        activeHolds: parseInt(stats.studentsOnHold ?? '0', 10),
        highSeverityHolds: parseInt(stats.highSeverityHolds ?? '0', 10),
        holdsToday: parseInt(stats.holdsToday ?? '0', 10),
        resolvedWaiting: parseInt(stats.resolvedWaiting ?? '0', 10),
      },
      data,
      pagination: { total, page, pageSize, totalPages },
    })
  } catch (err) {
    console.error('GET DEPT HOLDS QUEUE ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

// ── GET /api/holds/active ────────────────────────────────────────────────────
export const getActiveHolds = async (req, res) => {
  const {
    severity: severityFilter, department: deptFilter,
    dateFrom, dateTo, page: pageParam = '1', pageSize: pageSizeParam = '50',
  } = req.query
  const { id: userId, role, assignedDepartmentIds } = req.user

  const page = Math.max(1, parseInt(pageParam, 10) || 1)
  const pageSize = Math.max(1, parseInt(pageSizeParam, 10) || 50)
  const offset = (page - 1) * pageSize

  const conditions = [`h."isActive" = true`]
  const params = []
  let idx = 1

  if (role !== 'ADMIN' && assignedDepartmentIds?.length) {
    conditions.push(`h."departmentId" = ANY($${idx++})`)
    params.push(assignedDepartmentIds)
  }
  if (deptFilter) { conditions.push(`cd.code = $${idx++}`); params.push(deptFilter) }
  if (severityFilter) { conditions.push(`h.severity = $${idx++}::"HoldSeverity"`); params.push(severityFilter) }
  if (dateFrom) { conditions.push(`h."createdAt" >= $${idx++}`); params.push(new Date(dateFrom)) }
  if (dateTo) { conditions.push(`h."createdAt" <= $${idx++}`); params.push(new Date(dateTo)) }

  const whereClause = conditions.join(' AND ')

  try {
    const countRes = await pool.query(
      `SELECT COUNT(*) AS total FROM clearance_holds h
       JOIN clearance_departments cd ON cd.id = h."departmentId" WHERE ${whereClause}`,
      params
    )
    const total = parseInt(countRes.rows[0].total, 10)

    const dataRes = await pool.query(
      `SELECT h.id AS "holdId", h."studentId", h."holdType", h.severity, h.reason, h."createdAt",
              s.name AS "studentName", s.department AS "studentDepartment",
              cd.name AS "officeName", cd.code AS "officeCode", u.name AS "officerName"
       FROM clearance_holds h
       JOIN "Student" s ON s.id = h."studentId"
       JOIN clearance_departments cd ON cd.id = h."departmentId"
       JOIN "User" u ON u.id = h."placedById"
       WHERE ${whereClause}
       ORDER BY CASE h.severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
                h."createdAt" DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, pageSize, offset]
    )

    res.json({
      data: dataRes.rows,
      pagination: { total, page, pageSize, totalPages: Math.ceil(total / pageSize) },
    })
  } catch (err) {
    console.error('GET ACTIVE HOLDS ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}
