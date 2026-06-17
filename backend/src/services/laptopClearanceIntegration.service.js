import prisma from '../lib/prisma.js'

/**
 * The department `code` value used in `clearance_departments` for the laptop
 * security department. Must match whatever was inserted via the admin API or seed.
 */
const LAPTOP_SECURITY_DEPT_CODE = 'LAPTOP_SECURITY'

/**
 * LaptopClearanceIntegrationService
 *
 * Bridges the Laptop model and the clearance workflow.
 * When a student has a LOST or STOLEN laptop, this service:
 *   1. Auto-rejects the LAPTOP_SECURITY department approval
 *   2. Blocks the entire ClearanceRequest
 *   3. Writes an audit log entry
 *   4. Creates a student notification
 *
 * It also exposes `releaseBlock` to undo the block once the laptop issue is resolved.
 */
export class LaptopClearanceIntegrationService {
  // ─── runSecurityCheck ──────────────────────────────────────────────────────
  /**
   * Checks all laptops owned by `ownerUserId` for LOST or STOLEN status.
   * If any are found, auto-rejects the LAPTOP_SECURITY department approval
   * and blocks the ClearanceRequest.
   *
   * Safe to call multiple times — if the approval is already REJECTED it is
   * left untouched (idempotent on the approval record).
   *
   * @param {string} requestId    - ClearanceRequest id
   * @param {string} ownerUserId  - User.id of the student (used to query Laptop.ownerId)
   * @returns {Promise<SecurityCheckResult>}
   *
   * @typedef {object} SecurityCheckResult
   * @property {boolean}      blocked          - Whether the request is now blocked
   * @property {object|null}  offendingLaptop  - The first LOST/STOLEN laptop found, or null
   * @property {string}       requestStatus    - Updated ClearanceRequest status
   * @property {string|null}  approvalStatus   - LAPTOP_SECURITY approval status after check
   */
  async runSecurityCheck(requestId, ownerUserId) {
    // 1. Find the first LOST or STOLEN laptop owned by this user
    const offendingLaptop = await prisma.laptop.findFirst({
      where: {
        ownerId: ownerUserId,
        securityStatus: { in: ['LOST', 'STOLEN'] },
      },
      select: {
        id: true,
        serialNumber: true,
        brand: true,
        model: true,
        securityStatus: true,
      },
    })

    if (!offendingLaptop) {
      // No security issue — ensure the request is not blocked
      const request = await prisma.clearanceRequest.findUnique({
        where: { id: requestId },
        select: { status: true, blocked: true },
      })
      return {
        blocked: false,
        offendingLaptop: null,
        requestStatus: request?.status ?? 'UNKNOWN',
        approvalStatus: null,
      }
    }

    // 2. Locate the LAPTOP_SECURITY department
    const laptopSecurityDept = await prisma.clearanceDepartment.findFirst({
      where: { code: LAPTOP_SECURITY_DEPT_CODE, isActive: true },
      select: { id: true, name: true },
    })

    if (!laptopSecurityDept) {
      // Department not configured — still block the request but skip approval update
      const request = await this._blockRequest(requestId, offendingLaptop)
      return {
        blocked: true,
        offendingLaptop,
        requestStatus: request.status,
        approvalStatus: null,
      }
    }

    // 3. Find the LAPTOP_SECURITY approval for this specific request
    const laptopApproval = await prisma.clearanceApproval.findUnique({
      where: {
        requestId_departmentId: {
          requestId,
          departmentId: laptopSecurityDept.id,
        },
      },
      select: { id: true, status: true },
    })

    // 4. Run everything atomically
    const result = await prisma.$transaction(async (tx) => {
      let approvalStatus = laptopApproval?.status ?? null

      // Only act on the approval if it hasn't been decided yet
      if (laptopApproval && laptopApproval.status === 'PENDING') {
        const rejectionComment = this._buildRejectionComment(offendingLaptop)

        await tx.clearanceApproval.update({
          where: { id: laptopApproval.id },
          data: {
            status: 'REJECTED',
            actedAt: new Date(),
            comment: rejectionComment,
            autoApproved: false,
            issueType: 'STOLEN_LAPTOP',
            issueDescription: rejectionComment,
          },
        })
        approvalStatus = 'REJECTED'
      }

      const blockReason = this._buildRejectionComment(offendingLaptop)

      // Block the ClearanceRequest and record which laptop caused it
      const updatedRequest = await tx.clearanceRequest.update({
        where: { id: requestId },
        data: {
          status: 'REJECTED',
          blocked: true,
          blockedByLaptopId: offendingLaptop.id,
          blockedReason: blockReason,
        },
        select: { id: true, status: true, blocked: true, blockedByLaptopId: true, studentId: true },
      })

      // Propagate security block to every department approval (Req 2.1, Property 4)
      await this._propagateBlockToAllDepartments(tx, requestId, offendingLaptop, laptopSecurityDept?.id)

      // Audit log
      await tx.clearanceAuditLog.create({
        data: {
          requestId,
          action: 'LAPTOP_SECURITY_BLOCKED',
          meta: {
            laptopId: offendingLaptop.id,
            serialNumber: offendingLaptop.serialNumber,
            securityStatus: offendingLaptop.securityStatus,
            departmentId: laptopSecurityDept?.id ?? null,
          },
        },
      })

      // Student notification
      await tx.notification.create({
        data: {
          type: 'CLEARANCE_REJECTED',
          title: 'Clearance Blocked — Laptop Security Issue',
          body: this._buildNotificationBody(offendingLaptop),
          clearanceRequestId: requestId,
          studentId: updatedRequest.studentId,
        },
      })

      return { updatedRequest, approvalStatus }
    })

    return {
      blocked: true,
      offendingLaptop,
      requestStatus: result.updatedRequest.status,
      approvalStatus: result.approvalStatus,
    }
  }

  // ─── releaseBlock ──────────────────────────────────────────────────────────
  /**
   * Releases a laptop-caused block on a ClearanceRequest.
   * Re-runs the security check first — if the student still has a LOST/STOLEN
   * laptop the block is NOT released and an error is thrown.
   *
   * When safe to release:
   *   - Clears `blocked` and `blockedByLaptopId` on the request
   *   - Resets the LAPTOP_SECURITY approval back to PENDING
   *   - Recomputes the request status (PENDING or PARTIALLY_CLEARED)
   *   - Writes an audit log entry
   *
   * @param {string} requestId    - ClearanceRequest id
   * @param {string} ownerUserId  - User.id of the student
   * @param {string} performedById - Admin/officer user id performing the release
   * @returns {Promise<{requestStatus: string, approvalStatus: string}>}
   */
  async releaseBlock(requestId, ownerUserId, performedById) {
    // Confirm no LOST/STOLEN laptops remain
    const stillBlocked = await prisma.laptop.findFirst({
      where: {
        ownerId: ownerUserId,
        securityStatus: { in: ['LOST', 'STOLEN'] },
      },
      select: { id: true, serialNumber: true, securityStatus: true },
    })

    if (stillBlocked) {
      const err = new Error(
        `Cannot release block: laptop ${stillBlocked.serialNumber} is still ${stillBlocked.securityStatus}`
      )
      err.code = 'LAPTOP_STILL_BLOCKED'
      err.statusCode = 409
      throw err
    }

    const laptopSecurityDept = await prisma.clearanceDepartment.findFirst({
      where: { code: LAPTOP_SECURITY_DEPT_CODE, isActive: true },
      select: { id: true },
    })

    const result = await prisma.$transaction(async (tx) => {
      // Reset the LAPTOP_SECURITY approval to PENDING if it was auto-rejected
      let approvalStatus = 'PENDING'
      if (laptopSecurityDept) {
        const approval = await tx.clearanceApproval.findUnique({
          where: {
            requestId_departmentId: {
              requestId,
              departmentId: laptopSecurityDept.id,
            },
          },
          select: { id: true, status: true },
        })

        if (approval && approval.status === 'REJECTED') {
          await tx.clearanceApproval.update({
            where: { id: approval.id },
            data: {
              status: 'PENDING',
              approverId: null,
              actedAt: null,
              comment: null,
              issueType: null,
              issueDescription: null,
              verificationStatus: 'PENDING',
              verificationResult: null,
              verificationFailureReasons: null,
              reviewReasons: null,
              needsManualReview: false,
              verifiedAt: null,
              autoApproved: false,
            },
          })
        }
        approvalStatus = approval?.status === 'REJECTED' ? 'PENDING' : (approval?.status ?? 'PENDING')
      }

      // Clear security-block markers from all approvals
      await tx.clearanceApproval.updateMany({
        where: {
          requestId,
          verificationStatus: 'BLOCKED',
        },
        data: {
          verificationStatus: 'PENDING',
          verificationFailureReasons: null,
          reviewReasons: null,
          needsManualReview: false,
          issueType: null,
          issueDescription: null,
        },
      })

      // Recompute request status from remaining approvals
      const allApprovals = await tx.clearanceApproval.findMany({
        where: { requestId },
        select: { status: true },
      })
      const anyApproved = allApprovals.some((a) => a.status === 'APPROVED' || a.status === 'SKIPPED')
      const newStatus = anyApproved ? 'PARTIALLY_CLEARED' : 'PENDING'

      const updatedRequest = await tx.clearanceRequest.update({
        where: { id: requestId },
        data: {
          status: newStatus,
          blocked: false,
          blockedByLaptopId: null,
          blockedReason: null,
        },
        select: { id: true, status: true },
      })

      // Audit log
      await tx.clearanceAuditLog.create({
        data: {
          requestId,
          action: 'LAPTOP_SECURITY_RELEASED',
          performedById,
          meta: { newStatus },
        },
      })

      return { requestStatus: updatedRequest.status, approvalStatus, studentId: null }
    })

    const request = await prisma.clearanceRequest.findUnique({
      where: { id: requestId },
      select: { studentId: true },
    })

    if (request?.studentId) {
      await this._reverifyDepartmentsAfterUnblock(requestId, request.studentId)
    }

    // Notify student that the security block was lifted
    if (request?.studentId) {
      await prisma.notification.create({
        data: {
          type: 'CLEARANCE_UNBLOCKED',
          title: 'Clearance Security Block Removed',
          body:
            'Your laptop security issue has been resolved. Your clearance request is active again and departments will re-verify your records.',
          clearanceRequestId: requestId,
          studentId: request.studentId,
        },
      })
    }

    return result
  }

  // ─── handleLaptopSecurityStatusChange ───────────────────────────────────────
  /**
   * Called when a laptop's securityStatus changes. Blocks or unblocks affected
   * clearance requests and re-runs department verification when resolved.
   *
   * @param {string} laptopId
   * @param {'OK'|'LOST'|'STOLEN'} newSecurityStatus
   * @param {string} [performedById] - User performing the change (for audit)
   */
  async handleLaptopSecurityStatusChange(laptopId, newSecurityStatus, performedById = null) {
    const laptop = await prisma.laptop.findUnique({
      where: { id: laptopId },
      select: { id: true, ownerId: true, securityStatus: true },
    })

    if (!laptop) {
      const err = new Error(`Laptop not found: ${laptopId}`)
      err.code = 'NOT_FOUND'
      err.statusCode = 404
      throw err
    }

    if (newSecurityStatus === 'LOST' || newSecurityStatus === 'STOLEN') {
      const activeRequests = await prisma.clearanceRequest.findMany({
        where: {
          requestedById: laptop.ownerId,
          status: { in: ['PENDING', 'PARTIALLY_CLEARED'] },
        },
        select: { id: true },
      })

      const results = []
      for (const { id } of activeRequests) {
        results.push(await this.runSecurityCheck(id, laptop.ownerId))
      }
      return { action: 'BLOCKED', results }
    }

    if (newSecurityStatus === 'OK') {
      const blockedRequests = await prisma.clearanceRequest.findMany({
        where: {
          blocked: true,
          blockedByLaptopId: laptopId,
          status: { in: ['PENDING', 'PARTIALLY_CLEARED', 'REJECTED'] },
        },
        select: { id: true },
      })

      const results = []
      for (const { id } of blockedRequests) {
        results.push(await this.releaseBlock(id, laptop.ownerId, performedById))
      }
      return { action: 'UNBLOCKED', results }
    }

    return { action: 'NONE', results: [] }
  }

  // ─── getLaptopSecurityStatus ───────────────────────────────────────────────
  /**
   * Returns a summary of all laptops owned by the student and whether any
   * would block clearance. Useful for pre-flight checks before initiating.
   *
   * @param {string} ownerUserId
   * @returns {Promise<{canProceed: boolean, laptops: object[], blockingLaptops: object[]}>}
   */
  async getLaptopSecurityStatus(ownerUserId) {
    const laptops = await prisma.laptop.findMany({
      where: { ownerId: ownerUserId },
      select: {
        id: true,
        serialNumber: true,
        brand: true,
        model: true,
        securityStatus: true,
        verificationStatus: true,
      },
    })

    const blockingLaptops = laptops.filter(
      (l) => l.securityStatus === 'LOST' || l.securityStatus === 'STOLEN'
    )

    return {
      canProceed: blockingLaptops.length === 0,
      laptops,
      blockingLaptops,
    }
  }

  // ─── Private helpers ───────────────────────────────────────────────────────

  /** Blocks the request without touching any approval (used when dept not configured). */
  async _blockRequest(requestId, offendingLaptop) {
    const blockReason = this._buildRejectionComment(offendingLaptop)
    return prisma.$transaction(async (tx) => {
      const request = await tx.clearanceRequest.update({
        where: { id: requestId },
        data: {
          status: 'REJECTED',
          blocked: true,
          blockedByLaptopId: offendingLaptop.id,
          blockedReason: blockReason,
        },
        select: { id: true, status: true, blocked: true, studentId: true },
      })

      await this._propagateBlockToAllDepartments(tx, requestId, offendingLaptop, null)
      return request
    })
  }

  /**
   * Marks every pending department approval as blocked by laptop security so
   * auto-verification and officer queues reflect the cross-department hold.
   */
  async _propagateBlockToAllDepartments(tx, requestId, offendingLaptop, laptopSecurityDeptId) {
    const blockReasons = [
      `LAPTOP_SECURITY_BLOCK: Laptop ${offendingLaptop.serialNumber} is ${offendingLaptop.securityStatus}`,
    ]

    const approvals = await tx.clearanceApproval.findMany({
      where: { requestId, status: { in: ['PENDING', 'REJECTED'] } },
      select: { id: true, departmentId: true },
    })

    for (const approval of approvals) {
      const isLaptopDept = laptopSecurityDeptId && approval.departmentId === laptopSecurityDeptId
      await tx.clearanceApproval.update({
        where: { id: approval.id },
        data: {
          verificationStatus: 'BLOCKED',
          needsManualReview: false,
          verificationFailureReasons: blockReasons,
          reviewReasons: blockReasons,
          ...(!isLaptopDept
            ? {
                issueType: 'LAPTOP_SECURITY_HOLD',
                issueDescription: this._buildRejectionComment(offendingLaptop),
              }
            : {}),
        },
      })
    }
  }

  /**
   * Re-runs auto-verification for all departments after a security block is lifted.
   */
  async _reverifyDepartmentsAfterUnblock(requestId, studentId) {
    const { autoVerificationService } = await import('./autoVerification.service.js')

    const approvals = await prisma.clearanceApproval.findMany({
      where: { requestId, status: 'PENDING' },
      include: { department: { select: { code: true } } },
    })

    const deptCodeMap = {
      REGISTRAR: 'REGISTRAR',
      LIBRARY: 'LIBRARY',
      FINANCE: 'FINANCE',
      DORMITORY: 'DORM',
      STUDENT_AFFAIRS: 'AFFAIRS',
      LAPTOP_SECURITY: 'LAPTOP',
    }

    for (const approval of approvals) {
      const deptCode = deptCodeMap[approval.department.code]
      if (!deptCode) continue

      try {
        const result = await autoVerificationService.verifyStudent(studentId, deptCode, {
          useCache: false,
          forceRefresh: true,
        })
        await autoVerificationService.applyVerificationResult(approval.id, result)
      } catch (error) {
        await prisma.clearanceApproval.update({
          where: { id: approval.id },
          data: {
            verificationStatus: 'NEEDS_REVIEW',
            needsManualReview: true,
            reviewReasons: [`Re-verification failed: ${error.message}`],
            verificationFailureReasons: [`Re-verification failed: ${error.message}`],
          },
        })
      }
    }

    await prisma.clearanceRequest.update({
      where: { id: requestId },
      data: { blockedReason: null },
    })
    await autoVerificationService.recomputeRequestStatus(requestId)
  }

  /** Builds the human-readable rejection comment stored on the approval. */
  _buildRejectionComment(laptop) {
    return (
      `Clearance automatically blocked: your laptop ` +
      `(${laptop.brand} ${laptop.model}, S/N: ${laptop.serialNumber}) ` +
      `has been reported as ${laptop.securityStatus.toLowerCase()}. ` +
      `Please resolve this issue with the Laptop Security office before proceeding.`
    )
  }

  /** Builds the notification body sent to the student. */
  _buildNotificationBody(laptop) {
    return (
      `Your clearance request has been blocked because your laptop ` +
      `(${laptop.brand} ${laptop.model}, S/N: ${laptop.serialNumber}) ` +
      `is marked as ${laptop.securityStatus.toLowerCase()}. ` +
      `Contact the Laptop Security department to resolve this before reapplying.`
    )
  }
}

export const laptopClearanceIntegrationService = new LaptopClearanceIntegrationService()
