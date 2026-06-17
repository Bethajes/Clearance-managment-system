import crypto from 'crypto'
import pool from '../lib/db.js'
import { getSystemUserIdViaPool } from './autoVerification.pool.js'
import { processRequestVerificationViaPool } from './autoVerification.pool.js'

/**
 * Create a clearance request + per-department approvals so a student is visible
 * in department queues (Requirements 4.5, Property 21).
 */
export async function initiateClearanceForStudent({
  studentId,
  requestedById,
  requestType = 'GRADUATION',
  academicYear = null,
  semester = null,
  source = 'STUDENT_REGISTRATION',
  triggerVerification = true,
}) {
  const studentRes = await pool.query(
    `SELECT s.id AS "studentId", u.id AS "userId"
     FROM "Student" s
     LEFT JOIN "User" u ON u."studentId" = s.id
     WHERE s.id = $1`,
    [studentId]
  )

  if (!studentRes.rows.length) {
    return { created: false, reason: 'STUDENT_NOT_FOUND' }
  }

  const { userId } = studentRes.rows[0]
  const actorId = requestedById || userId || (await getSystemUserIdViaPool())

  const activeRes = await pool.query(
    `SELECT id FROM clearance_requests
     WHERE "studentId" = $1
       AND "requestType" = $2
       AND status IN ('PENDING', 'PARTIALLY_CLEARED')`,
    [studentId, requestType]
  )
  if (activeRes.rows.length) {
    return {
      created: false,
      reason: 'ACTIVE_REQUEST_EXISTS',
      requestId: activeRes.rows[0].id,
    }
  }

  const cooldownRes = await pool.query(
    `SELECT "requestedAt" FROM clearance_requests
     WHERE "studentId" = $1 AND "requestType" = $2 AND status = 'REJECTED'
     ORDER BY "requestedAt" DESC LIMIT 1`,
    [studentId, requestType]
  )
  if (cooldownRes.rows.length) {
    const rejectedAt = new Date(cooldownRes.rows[0].requestedAt)
    const hoursSince = (Date.now() - rejectedAt.getTime()) / 3600_000
    if (hoursSince < 24) {
      return { created: false, reason: 'COOLDOWN_NOT_ELAPSED' }
    }
  }

  const deptRes = await pool.query(
    `SELECT id, code, name FROM clearance_departments WHERE "isActive" = true ORDER BY "orderIndex" ASC`
  )
  const departments = deptRes.rows
  if (!departments.length) {
    return { created: false, reason: 'NO_ACTIVE_DEPARTMENTS' }
  }

  let blockedLaptop = null
  if (userId) {
    const laptopRes = await pool.query(
      `SELECT id FROM "Laptop"
       WHERE "ownerId" = $1 AND "securityStatus" IN ('LOST', 'STOLEN')
       LIMIT 1`,
      [userId]
    )
    blockedLaptop = laptopRes.rows[0] || null
  }

  const client = await pool.connect()
  let requestId
  try {
    await client.query('BEGIN')
    requestId = crypto.randomUUID()

    await client.query(
      `INSERT INTO clearance_requests
         (id, "studentId", "requestedById", status, blocked, "blockedByLaptopId", "academicYear", semester, "requestType")
       VALUES ($1, $2, $3, 'PENDING', $4, $5, $6, $7, $8)`,
      [
        requestId,
        studentId,
        actorId,
        blockedLaptop !== null,
        blockedLaptop ? blockedLaptop.id : null,
        academicYear,
        semester,
        requestType,
      ]
    )

    for (const dept of departments) {
      await client.query(
        `INSERT INTO clearance_approvals (id, "requestId", "departmentId", status)
         VALUES ($1, $2, $3, 'APPROVED')`,
        [crypto.randomUUID(), requestId, dept.id]
      )
    }

    await client.query(
      `INSERT INTO clearance_audit_logs (id, "requestId", action, "performedById", meta)
       VALUES ($1, $2, 'REQUEST_INITIATED', $3, $4)`,
      [
        crypto.randomUUID(),
        requestId,
        actorId,
        JSON.stringify({ source, requestType, academicYear, semester }),
      ]
    )

    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }

  if (triggerVerification) {
    const uid = userId || actorId
    setImmediate(async () => {
      try {
        if (blockedLaptop) {
          const { laptopClearanceIntegrationService } = await import(
            './laptopClearanceIntegration.service.js'
          )
          await laptopClearanceIntegrationService.runSecurityCheck(requestId, uid)
        } else {
          await processRequestVerificationViaPool(requestId)
        }
      } catch (err) {
        console.error(`Auto-verification failed for ${studentId}:`, err.message)
      }
    })
  }

  return {
    created: true,
    requestId,
    blocked: blockedLaptop !== null,
    departmentCount: departments.length,
  }
}

/**
 * Search all students in the central database (Requirements 3.5, Property 19/21).
 */
export async function searchStudentsInCentralDb(query, { limit = 50, offset = 0 } = {}) {
  const term = `%${String(query).trim()}%`
  const countRes = await pool.query(
    `SELECT COUNT(*)::int AS total FROM "Student"
     WHERE name ILIKE $1 OR id ILIKE $1 OR username ILIKE $1`,
    [term]
  )
  const dataRes = await pool.query(
    `SELECT id, id AS student_id, username, name, name AS full_name,
            email, department, "isActivated", photo
     FROM "Student"
     WHERE name ILIKE $1 OR id ILIKE $1 OR username ILIKE $1
     ORDER BY name ASC
     LIMIT $2 OFFSET $3`,
    [term, limit, offset]
  )
  return {
    data: dataRes.rows,
    pagination: {
      total: countRes.rows[0].total,
      limit,
      offset,
    },
  }
}
