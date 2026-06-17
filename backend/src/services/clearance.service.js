import prisma from '../lib/prisma.js'
import { laptopClearanceIntegrationService } from './laptopClearanceIntegration.service.js'
import { autoVerificationService } from './autoVerification.service.js'

/**
 * ClearanceService
 *
 * Encapsulates all clearance business logic using Prisma ORM.
 * Each method maps to a distinct phase of the clearance lifecycle.
 */
export class ClearanceService {
  // ─── 1. initiateClearance ──────────────────────────────────────────────────
  /**
   * Creates a new ClearanceRequest for a student and auto-generates one
   * ClearanceApproval per active ClearanceDepartment.
   *
   * Also runs the laptop security check and sets `blocked` / `blockedByLaptopId`
   * if the student owns a LOST or STOLEN laptop.
   *
   * @param {object} params
   * @param {string} params.studentId       - Student record id
   * @param {string} params.requestedById   - User id of the authenticated student
   * @param {string} [params.academicYear]
   * @param {string} [params.semester]
   * @param {string} [params.requestType]   - Defaults to "GRADUATION"
   * @returns {Promise<{request: object, approvals: object[]}>}
   */
  async initiateClearance({ studentId, requestedById, academicYear, semester, requestType = 'GRADUATION' }) {
    // Guard: no duplicate active request for the same requestType
    const existing = await prisma.clearanceRequest.findFirst({
      where: {
        studentId,
        requestType,
        status: { in: ['PENDING', 'PARTIALLY_CLEARED'] },
      },
    })
    if (existing) {
      const err = new Error(`Active clearance request of type ${requestType} already exists`)
      err.code = 'DUPLICATE_ACTIVE_REQUEST'
      err.statusCode = 409
      throw err
    }

    // Guard: 24-hour cooldown after a REJECTED request of the same requestType
    const lastRejected = await prisma.clearanceRequest.findFirst({
      where: { studentId, requestType, status: 'REJECTED' },
      orderBy: { requestedAt: 'desc' },
    })
    if (lastRejected) {
      const hoursSince = (Date.now() - lastRejected.requestedAt.getTime()) / (1000 * 60 * 60)
      if (hoursSince < 24) {
        const remainingHours = Math.ceil(24 - hoursSince)
        const err = new Error(`Cooldown active. Please wait ${remainingHours} more hour(s) before reapplying.`)
        err.code = 'COOLDOWN_ACTIVE'
        err.statusCode = 429
        err.remainingHours = remainingHours
        throw err
      }
    }

    // Fetch all active departments ordered by their workflow sequence
    const departments = await prisma.clearanceDepartment.findMany({
      where: { isActive: true },
      orderBy: { orderIndex: 'asc' },
    })

    // Laptop security check — find any LOST/STOLEN laptop owned by this user
    const blockedLaptop = await prisma.laptop.findFirst({
      where: {
        ownerId: requestedById,
        securityStatus: { in: ['LOST', 'STOLEN'] },
      },
      select: { id: true },
    })

    // Run everything in a single transaction so the DB is never left in a partial state
    const result = await prisma.$transaction(async (tx) => {
      const request = await tx.clearanceRequest.create({
        data: {
          studentId,
          requestedById,
          status: 'PENDING',
          blocked: blockedLaptop !== null,
          blockedByLaptopId: blockedLaptop?.id ?? null,
          academicYear: academicYear ?? null,
          semester: semester ?? null,
          requestType,
        },
      })

      // Auto-generate one approval per active department
      const approvals = await Promise.all(
        departments.map((dept) =>
          tx.clearanceApproval.create({
            data: {
              requestId: request.id,
              departmentId: dept.id,
              status: 'PENDING',
            },
            include: { department: { select: { name: true, code: true } } },
          })
        )
      )

      // Audit log
      await tx.clearanceAuditLog.create({
        data: {
          requestId: request.id,
          action: 'REQUEST_INITIATED',
          performedById: requestedById,
          meta: { requestType, academicYear, semester },
        },
      })

      return { request, approvals }
    })

    // If a blocked laptop was found, run the full integration check so the
    // LAPTOP_SECURITY approval is auto-rejected and the request is blocked
    // atomically (separate transaction — request already committed above).
    if (blockedLaptop) {
      await laptopClearanceIntegrationService.runSecurityCheck(result.request.id, requestedById)
    } else {
      // Req 1.10 / 1.11: auto-approve complete records; flag incomplete data for review
      await autoVerificationService.processRequestVerification(result.request.id)
      result.approvals = await prisma.clearanceApproval.findMany({
        where: { requestId: result.request.id },
        include: { department: { select: { name: true, code: true } } },
      })
    }

    return result
  }

  // ─── 2. processDepartmentApproval ─────────────────────────────────────────
  /**
   * Approves or rejects a single ClearanceApproval on behalf of a department officer.
   * Updates the parent ClearanceRequest status and writes an audit log + notification.
   *
   * @param {object} params
   * @param {string} params.approvalId  - ClearanceApproval id
   * @param {'APPROVED'|'REJECTED'} params.decision
   * @param {string} params.officerId   - User id of the acting officer
   * @param {string} [params.comment]   - Required when decision is REJECTED
   * @returns {Promise<{approval: object, requestStatus: string}>}
   */
  async processDepartmentApproval({ approvalId, decision, officerId, comment }) {
    if (decision === 'REJECTED' && (!comment || comment.trim() === '')) {
      const err = new Error('A rejection reason (comment) is required')
      err.code = 'MISSING_REJECTION_COMMENT'
      err.statusCode = 400
      throw err
    }

    const existing = await prisma.clearanceApproval.findUnique({
      where: { id: approvalId },
      include: {
        department: { select: { name: true } },
        request: { select: { studentId: true } },
      },
    })

    if (!existing) {
      const err = new Error('Clearance approval not found')
      err.code = 'NOT_FOUND'
      err.statusCode = 404
      throw err
    }

    if (existing.status === 'APPROVED' || existing.status === 'REJECTED') {
      const err = new Error('This approval has already been acted upon')
      err.code = 'ALREADY_ACTED'
      err.statusCode = 409
      throw err
    }

    const request = await prisma.clearanceRequest.findUnique({
      where: { id: existing.requestId },
      select: { blocked: true, blockedReason: true },
    })

    if (request?.blocked) {
      const err = new Error(
        request.blockedReason ||
          'This clearance request is blocked due to a laptop security issue. Resolve the issue before proceeding.'
      )
      err.code = 'CLEARANCE_BLOCKED'
      err.statusCode = 403
      throw err
    }

    const result = await prisma.$transaction(async (tx) => {
      // Update the approval record
      const approval = await tx.clearanceApproval.update({
        where: { id: approvalId },
        data: {
          status: decision,
          approverId: officerId,
          actedAt: new Date(),
          comment: comment?.trim() ?? null,
        },
      })

      // Re-evaluate the parent request status
      const requestStatus = await this._recomputeRequestStatus(tx, existing.requestId, decision)

      // Audit log
      const auditAction = decision === 'APPROVED' ? 'DEPARTMENT_APPROVED' : 'DEPARTMENT_REJECTED'
      await tx.clearanceAuditLog.create({
        data: {
          requestId: existing.requestId,
          action: auditAction,
          performedById: officerId,
          meta: {
            departmentId: existing.departmentId,
            ...(decision === 'REJECTED' ? { comment: comment.trim() } : {}),
          },
        },
      })

      // Notification for the student
      const notifType = decision === 'APPROVED' ? 'CLEARANCE_APPROVED' : 'CLEARANCE_REJECTED'
      const notifBody = decision === 'APPROVED'
        ? `Your clearance request has been approved by ${existing.department.name}`
        : `Your clearance request was rejected by ${existing.department.name}: ${comment.trim()}`

      await tx.notification.create({
        data: {
          type: notifType,
          title: decision === 'APPROVED' ? 'Clearance Approved' : 'Clearance Rejected',
          body: notifBody,
          clearanceRequestId: existing.requestId,
          studentId: existing.request.studentId,
        },
      })

      return { approval, requestStatus }
    })

    return result
  }

  // ─── 3. autoCheckLaptopSecurity ───────────────────────────────────────────
  /**
   * Checks whether the student's user account owns any LOST or STOLEN laptop
   * and updates the ClearanceRequest's `blocked` / `blockedByLaptopId` fields
   * accordingly. Intended to be called on reset or on-demand re-evaluation.
   *
   * @param {string} requestId   - ClearanceRequest id
   * @param {string} ownerUserId - User id whose laptops should be checked
   * @returns {Promise<{blocked: boolean, blockedByLaptopId: string|null, request: object}>}
   */
  async autoCheckLaptopSecurity(requestId, ownerUserId, performedById = null) {
    const blockedLaptop = await prisma.laptop.findFirst({
      where: {
        ownerId: ownerUserId,
        securityStatus: { in: ['LOST', 'STOLEN'] },
      },
      select: { id: true },
    })

    if (blockedLaptop) {
      const checkResult = await laptopClearanceIntegrationService.runSecurityCheck(
        requestId,
        ownerUserId
      )
      const request = await prisma.clearanceRequest.findUnique({ where: { id: requestId } })
      return {
        blocked: checkResult.blocked,
        blockedByLaptopId: request?.blockedByLaptopId ?? blockedLaptop.id,
        request,
        securityCheck: checkResult,
      }
    }

    const existing = await prisma.clearanceRequest.findUnique({
      where: { id: requestId },
      select: { blocked: true },
    })

    if (existing?.blocked) {
      const releaseResult = await laptopClearanceIntegrationService.releaseBlock(
        requestId,
        ownerUserId,
        performedById
      )
      const request = await prisma.clearanceRequest.findUnique({ where: { id: requestId } })
      return {
        blocked: false,
        blockedByLaptopId: null,
        request,
        securityCheck: releaseResult,
      }
    }

    const request = await prisma.clearanceRequest.findUnique({ where: { id: requestId } })
    return {
      blocked: false,
      blockedByLaptopId: null,
      request,
      securityCheck: null,
    }
  }

  // ─── 4. checkClearanceCompletion ──────────────────────────────────────────
  /**
   * Checks whether all department approvals for a request are resolved
   * (APPROVED or SKIPPED) and transitions the request to CLEARED if so.
   *
   * Returns the current completion state without modifying the DB if not yet complete.
   *
   * @param {string} requestId
   * @returns {Promise<{isComplete: boolean, requestStatus: string, pendingCount: number}>}
   */
  async checkClearanceCompletion(requestId) {
    const approvals = await prisma.clearanceApproval.findMany({
      where: { requestId },
      select: { status: true },
    })

    if (approvals.length === 0) {
      return { isComplete: false, requestStatus: 'PENDING', pendingCount: 0 }
    }

    const pendingCount = approvals.filter((a) => a.status === 'PENDING').length
    const isComplete = approvals.every((a) => a.status === 'APPROVED' || a.status === 'SKIPPED')

    if (isComplete) {
      await prisma.clearanceRequest.update({
        where: { id: requestId },
        data: { status: 'CLEARED' },
      })

      await prisma.clearanceAuditLog.create({
        data: {
          requestId,
          action: 'CLEARANCE_COMPLETED',
          meta: { approvalCount: approvals.length },
        },
      })
    }

    const request = await prisma.clearanceRequest.findUnique({
      where: { id: requestId },
      select: { status: true },
    })

    return {
      isComplete,
      requestStatus: request.status,
      pendingCount,
    }
  }

  // ─── 5. getClearanceProgress ───────────────────────────────────────────────
  /**
   * Returns the completion percentage for a ClearanceRequest along with a
   * per-department breakdown of approval statuses.
   *
   * progressPercentage = floor( resolvedApprovals / totalApprovals * 100 )
   * where "resolved" means APPROVED or SKIPPED.
   *
   * @param {string} requestId
   * @returns {Promise<{progressPercentage: number, resolved: number, total: number, departments: object[]}>}
   */
  async getClearanceProgress(requestId) {
    const approvals = await prisma.clearanceApproval.findMany({
      where: { requestId },
      include: {
        department: { select: { id: true, name: true, code: true, orderIndex: true } },
      },
      orderBy: { department: { orderIndex: 'asc' } },
    })

    const total = approvals.length
    const resolved = approvals.filter((a) => a.status === 'APPROVED' || a.status === 'SKIPPED').length
    const progressPercentage = total === 0 ? 0 : Math.floor((resolved / total) * 100)

    const departments = approvals.map((a) => ({
      departmentId: a.departmentId,
      departmentName: a.department.name,
      departmentCode: a.department.code,
      approvalId: a.id,
      status: a.status,
      actedAt: a.actedAt,
      comment: a.comment,
      autoApproved: a.autoApproved,
    }))

    return { progressPercentage, resolved, total, departments }
  }

  // ─── Private helpers ───────────────────────────────────────────────────────

  /**
   * Recomputes and persists the parent ClearanceRequest status after an approval action.
   * Must be called inside an existing Prisma transaction (`tx`).
   *
   * @param {object} tx          - Prisma transaction client
   * @param {string} requestId
   * @param {'APPROVED'|'REJECTED'} latestDecision
   * @returns {Promise<string>} The new ClearanceRequest status
   */
  async _recomputeRequestStatus(tx, requestId, latestDecision) {
    if (latestDecision === 'REJECTED') {
      await tx.clearanceRequest.update({
        where: { id: requestId },
        data: { status: 'REJECTED' },
      })
      return 'REJECTED'
    }

    const allApprovals = await tx.clearanceApproval.findMany({
      where: { requestId },
      select: { status: true },
    })

    const allResolved = allApprovals.every((a) => a.status === 'APPROVED' || a.status === 'SKIPPED')
    const newStatus = allResolved ? 'CLEARED' : 'PARTIALLY_CLEARED'

    await tx.clearanceRequest.update({
      where: { id: requestId },
      data: { status: newStatus },
    })

    return newStatus
  }
}

// Export a singleton instance for use across the app
export const clearanceService = new ClearanceService()
