/**
 * Pool-based laptop clearance integration (for tests and environments without Prisma adapter).
 * Mirrors LaptopClearanceIntegrationService behavior using raw pg queries.
 */

import crypto from 'crypto'
import pool from '../lib/db.js'

const LAPTOP_SECURITY_DEPT_CODE = 'LAPTOP_SECURITY'

function buildRejectionComment(laptop) {
  return (
    `Clearance automatically blocked: your laptop ` +
    `(${laptop.brand} ${laptop.model}, S/N: ${laptop.serial_number}) ` +
    `has been reported as ${laptop.securityStatus.toLowerCase()}. ` +
    `Please resolve this issue with the Laptop Security office before proceeding.`
  )
}

function buildNotificationBody(laptop) {
  return (
    `Your clearance request has been blocked because your laptop ` +
    `(${laptop.brand} ${laptop.model}, S/N: ${laptop.serial_number}) ` +
    `is marked as ${laptop.securityStatus.toLowerCase()}. ` +
    `Contact the Laptop Security department to resolve this before reapplying.`
  )
}

async function propagateBlockToAllDepartments(client, requestId, offendingLaptop, laptopSecurityDeptId) {
  const blockReasons = [
    `LAPTOP_SECURITY_BLOCK: Laptop ${offendingLaptop.serial_number} is ${offendingLaptop.securityStatus}`,
  ]
  const blockReason = buildRejectionComment(offendingLaptop)

  const approvals = await client.query(
    `SELECT id, "departmentId", status FROM clearance_approvals WHERE "requestId" = $1`,
    [requestId]
  )

  for (const approval of approvals.rows) {
    if (approval.status !== 'PENDING' && approval.status !== 'REJECTED') continue
    const isLaptopDept = laptopSecurityDeptId && approval.departmentId === laptopSecurityDeptId
    await client.query(
      `UPDATE clearance_approvals
       SET "verificationStatus" = 'BLOCKED',
           "needsManualReview" = false,
           "verificationFailureReasons" = $1::jsonb,
           "reviewReasons" = $1::jsonb,
           "issueType" = CASE WHEN $2 THEN "issueType" ELSE 'LAPTOP_SECURITY_HOLD' END,
           "issueDescription" = CASE WHEN $2 THEN "issueDescription" ELSE $3 END
       WHERE id = $4`,
      [JSON.stringify(blockReasons), isLaptopDept, blockReason, approval.id]
    )
  }
}

export async function runSecurityCheckViaPool(requestId, ownerUserId) {
  const laptopRes = await pool.query(
    `SELECT id, "serialNumber" AS serial_number, brand, model, "securityStatus"
     FROM "Laptop"
     WHERE "ownerId" = $1 AND "securityStatus" IN ('LOST', 'STOLEN')
     LIMIT 1`,
    [ownerUserId]
  )

  if (laptopRes.rows.length === 0) {
    const req = await pool.query(`SELECT status FROM clearance_requests WHERE id = $1`, [requestId])
    return {
      blocked: false,
      offendingLaptop: null,
      requestStatus: req.rows[0]?.status ?? 'UNKNOWN',
    }
  }

  const offendingLaptop = laptopRes.rows[0]
  const deptRes = await pool.query(
    `SELECT id FROM clearance_departments WHERE code = $1 AND "isActive" = true LIMIT 1`,
    [LAPTOP_SECURITY_DEPT_CODE]
  )
  const laptopSecurityDeptId = deptRes.rows[0]?.id ?? null

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    if (laptopSecurityDeptId) {
      const approvalRes = await client.query(
        `SELECT id, status FROM clearance_approvals
         WHERE "requestId" = $1 AND "departmentId" = $2`,
        [requestId, laptopSecurityDeptId]
      )
      const laptopApproval = approvalRes.rows[0]
      if (laptopApproval?.status === 'PENDING') {
        const rejectionComment = buildRejectionComment(offendingLaptop)
        await client.query(
          `UPDATE clearance_approvals
           SET status = 'REJECTED', "actedAt" = NOW(), comment = $1,
               "autoApproved" = false, "issueType" = 'STOLEN_LAPTOP',
               "issueDescription" = $1
           WHERE id = $2`,
          [rejectionComment, laptopApproval.id]
        )
      }
    }

    const blockReason = buildRejectionComment(offendingLaptop)
    const requestRes = await client.query(
      `UPDATE clearance_requests
       SET status = 'REJECTED', blocked = true,
           "blockedByLaptopId" = $1, "blockedReason" = $2
       WHERE id = $3
       RETURNING id, status, "studentId"`,
      [offendingLaptop.id, blockReason, requestId]
    )

    await propagateBlockToAllDepartments(client, requestId, offendingLaptop, laptopSecurityDeptId)

    await client.query(
      `INSERT INTO clearance_audit_logs (id, "requestId", action, meta)
       VALUES ($1, $2, 'LAPTOP_SECURITY_BLOCKED', $3)`,
      [
        crypto.randomUUID(),
        requestId,
        JSON.stringify({
          laptopId: offendingLaptop.id,
          serialNumber: offendingLaptop.serial_number,
          securityStatus: offendingLaptop.securityStatus,
        }),
      ]
    )

    const studentId = requestRes.rows[0].studentId
    await client.query(
      `INSERT INTO "Notification" (id, type, title, body, "clearanceRequestId", "studentId")
       VALUES ($1, 'CLEARANCE_REJECTED', $2, $3, $4, $5)`,
      [
        crypto.randomUUID(),
        'Clearance Blocked — Laptop Security Issue',
        buildNotificationBody(offendingLaptop),
        requestId,
        studentId,
      ]
    )

    await client.query('COMMIT')
    return { blocked: true, offendingLaptop, requestStatus: requestRes.rows[0].status }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function releaseBlockViaPool(requestId, ownerUserId) {
  const stillBlocked = await pool.query(
    `SELECT id FROM "Laptop"
     WHERE "ownerId" = $1 AND "securityStatus" IN ('LOST', 'STOLEN') LIMIT 1`,
    [ownerUserId]
  )
  if (stillBlocked.rows.length > 0) {
    throw new Error('Cannot release block: laptop security issue still active')
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const deptRes = await client.query(
      `SELECT id FROM clearance_departments WHERE code = $1 AND "isActive" = true LIMIT 1`,
      [LAPTOP_SECURITY_DEPT_CODE]
    )
    const laptopSecurityDeptId = deptRes.rows[0]?.id

    if (laptopSecurityDeptId) {
      await client.query(
        `UPDATE clearance_approvals
         SET status = 'PENDING', "approverId" = NULL, "actedAt" = NULL,
             comment = NULL, "issueType" = NULL, "issueDescription" = NULL,
             "verificationStatus" = 'PENDING', "verificationResult" = NULL,
             "verificationFailureReasons" = NULL, "reviewReasons" = NULL,
             "needsManualReview" = false, "verifiedAt" = NULL, "autoApproved" = false
         WHERE "requestId" = $1 AND "departmentId" = $2 AND status = 'REJECTED'`,
        [requestId, laptopSecurityDeptId]
      )
    }

    await client.query(
      `UPDATE clearance_approvals
       SET "verificationStatus" = 'PENDING', "verificationFailureReasons" = NULL,
           "reviewReasons" = NULL, "needsManualReview" = false,
           "issueType" = NULL, "issueDescription" = NULL
       WHERE "requestId" = $1 AND "verificationStatus" = 'BLOCKED'`,
      [requestId]
    )

    const approvalsRes = await client.query(
      `SELECT status FROM clearance_approvals WHERE "requestId" = $1`,
      [requestId]
    )
    const anyApproved = approvalsRes.rows.some((a) => a.status === 'APPROVED' || a.status === 'SKIPPED')
    const newStatus = anyApproved ? 'PARTIALLY_CLEARED' : 'PENDING'

    await client.query(
      `UPDATE clearance_requests
       SET status = $1, blocked = false, "blockedByLaptopId" = NULL, "blockedReason" = NULL
       WHERE id = $2`,
      [newStatus, requestId]
    )

    await client.query(
      `INSERT INTO clearance_audit_logs (id, "requestId", action, meta)
       VALUES ($1, $2, 'LAPTOP_SECURITY_RELEASED', $3)`,
      [crypto.randomUUID(), requestId, JSON.stringify({ newStatus })]
    )

    await client.query('COMMIT')
    return { requestStatus: newStatus }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function handleLaptopSecurityStatusChangeViaPool(laptopId, newSecurityStatus) {
  const laptopRes = await pool.query(
    `SELECT id, "ownerId" FROM "Laptop" WHERE id = $1`,
    [laptopId]
  )
  if (laptopRes.rows.length === 0) {
    throw new Error(`Laptop not found: ${laptopId}`)
  }
  const { ownerId } = laptopRes.rows[0]

  if (newSecurityStatus === 'LOST' || newSecurityStatus === 'STOLEN') {
    const requests = await pool.query(
      `SELECT id FROM clearance_requests
       WHERE "requestedById" = $1 AND status IN ('PENDING', 'PARTIALLY_CLEARED')`,
      [ownerId]
    )
    const results = []
    for (const { id } of requests.rows) {
      results.push(await runSecurityCheckViaPool(id, ownerId))
    }
    return { action: 'BLOCKED', results }
  }

  if (newSecurityStatus === 'OK') {
    const requests = await pool.query(
      `SELECT id FROM clearance_requests
       WHERE blocked = true AND "blockedByLaptopId" = $1`,
      [laptopId]
    )
    const results = []
    for (const { id } of requests.rows) {
      results.push(await releaseBlockViaPool(id, ownerId))
    }
    return { action: 'UNBLOCKED', results }
  }

  return { action: 'NONE', results: [] }
}
