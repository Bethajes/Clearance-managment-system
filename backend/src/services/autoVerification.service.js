import prisma from '../lib/prisma.js'
import redis from '../lib/redis.js'
import {
  emitVerificationStarted,
  emitVerificationCompleted,
  emitVerificationStatusChanged,
  emitBulkProgress,
  emitBulkCompleted,
} from '../lib/websocket.js'
import {
  RegistrarVerifier,
  LibraryVerifier,
  FinanceVerifier,
  DormitoryVerifier,
  DisciplineVerifier,
  StudentAffairsVerifier,
  DepartmentHeadVerifier,
  LaptopSecurityVerifier,
} from './departmentVerifiers.js'
import {
  SYSTEM_USER_EMAIL,
  DEPT_CODE_TO_VERIFIER,
  buildApprovalUpdateData,
  computeReviewPriority,
  enrichVerificationResult,
} from './autoVerification.utils.js'

export { computeReviewPriority, enrichVerificationResult, buildApprovalUpdateData, DEPT_CODE_TO_VERIFIER }
/**
 * AutoVerificationService
 *
 * Core service for automated clearance verification across all departments.
 * Queries central database to verify student records against department-specific
 * criteria, reducing manual review to exceptional cases only.
 */
export class AutoVerificationService {
  // Department code constants
  static DEPARTMENTS = {
    REGISTRAR: 'REGISTRAR',
    LIBRARY: 'LIBRARY', 
    FINANCE: 'FINANCE',
    DORMITORY: 'DORMITORY',
    STUDENT_AFFAIRS: 'STUDENT_AFFAIRS',
    LAPTOP_SECURITY: 'LAPTOP_SECURITY'
  }

  // Verification result statuses
  static VERIFICATION_STATUS = {
    PENDING: 'PENDING',
    AUTO_APPROVED: 'AUTO_APPROVED',
    NEEDS_REVIEW: 'NEEDS_REVIEW',
    REJECTED: 'REJECTED',
    BLOCKED: 'BLOCKED'
  }

  // Default configuration
  static CONFIG = {
    MAX_RETRIES: 3,
    RETRY_DELAY_MS: 1000,
    BULK_BATCH_SIZE: 100,
    BULK_CONCURRENCY: 5,
    CACHE_TTL_HOURS: 1,
    QUERY_TIMEOUT_MS: 5000
  }

  _systemUserId = null

  /**
   * Verify a single student for a specific department
   * @param {string} studentId - Student ID to verify
   * @param {string} departmentCode - Department code (e.g., 'REGISTRAR', 'LIBRARY')
   * @param {object} options - Verification options
   * @returns {Promise<object>} Verification result
   */
  async verifyStudent(studentId, departmentCode, options = {}) {
    const { useCache = true, forceRefresh = false } = options

    // Laptop security blocks all departments (Property 4, Req 2.1)
    const laptopBlock = await this._checkLaptopSecurityBlock(studentId)
    if (laptopBlock) {
      return {
        studentId,
        departmentCode,
        verificationStatus: AutoVerificationService.VERIFICATION_STATUS.BLOCKED,
        verifiedAt: new Date(),
        verificationCriteria: [],
        autoApproved: false,
        needsManualReview: false,
        reviewReasons: [],
        blockingIssues: [laptopBlock.reason],
        laptopBlock,
      }
    }
    
    // Check cache first if enabled
    if (useCache && !forceRefresh) {
      const cachedResult = await this._getCachedVerification(studentId, departmentCode)
      if (cachedResult) {
        return cachedResult
      }
    }

    // Route to appropriate department verifier
    const verifier = this._getDepartmentVerifier(departmentCode)
    if (!verifier) {
      throw new Error(`No verifier found for department: ${departmentCode}`)
    }

    // Execute verification with retry logic
    const result = await this._executeWithRetry(
      () => verifier.verify(studentId),
      `Department verification: ${departmentCode} for student ${studentId}`
    )

    // Cache the result
    if (useCache) {
      await this._cacheVerificationResult(studentId, departmentCode, result)
    }

    // Create audit log
    await this._createAuditLog(studentId, departmentCode, 'AUTO_VERIFICATION', result)

    return result
  }

  /**
   * Resolve the system user id used as approver for auto-approvals.
   */
  async getSystemUserId() {
    if (this._systemUserId) return this._systemUserId

    let user = await prisma.user.findFirst({
      where: { email: SYSTEM_USER_EMAIL },
      select: { id: true },
    })

    if (!user) {
      user = await prisma.user.create({
        data: {
          name: 'Auto-Verification System',
          username: 'system',
          email: SYSTEM_USER_EMAIL,
          password: 'disabled',
          role: 'ADMIN',
          isVerified: true,
        },
        select: { id: true },
      })
    }

    this._systemUserId = user.id
    return this._systemUserId
  }

  /**
   * Persist a verification result onto a ClearanceApproval (auto-approve or flag for review).
   * @param {string} approvalId
   * @param {object} result - Verification result from verifyStudent
   */
  async applyVerificationResult(approvalId, result) {
    const approval = await prisma.clearanceApproval.findUnique({
      where: { id: approvalId },
      include: {
        request: { select: { id: true, blocked: true, studentId: true } },
      },
    })

    if (!approval) {
      throw new Error(`Clearance approval not found: ${approvalId}`)
    }

    if (approval.status !== 'PENDING') {
      return { skipped: true, reason: 'ALREADY_ACTED', approvalId }
    }

    const systemUserId = await this.getSystemUserId()
    const update = buildApprovalUpdateData(result, systemUserId)

    const updated = await prisma.clearanceApproval.update({
      where: { id: approvalId },
      data: {
        status: update.status,
        approverId: update.approverId,
        actedAt: update.actedAt,
        comment: update.comment,
        issueType: update.issueType,
        issueDescription: update.issueDescription,
        autoApproved: update.autoApproved,
        verificationStatus: update.verificationStatus,
        verificationResult: update.verificationResult,
        verificationFailureReasons: update.verificationFailureReasons,
        reviewReasons: update.reviewReasons,
        verifiedAt: update.verifiedAt,
        needsManualReview: update.needsManualReview,
      },
    })

    if (update.status === 'APPROVED') {
      await this.recomputeRequestStatus(approval.requestId)
    }

    await this._createAuditLog(
      approval.request.studentId,
      result.departmentCode,
      update.autoApproved ? 'AUTO_APPROVED' : 'MANUAL_REVIEW_FLAGGED',
      { approvalId, result: update.verificationResult }
    )

    return { skipped: false, approval: updated }
  }

  /**
   * Verify a student for one department and apply the outcome to its approval.
   */
  async verifyAndApply(approvalId, studentId, departmentCode) {
    const verifierCode = DEPT_CODE_TO_VERIFIER[departmentCode]
    if (!verifierCode) {
      throw new Error(`No verifier mapped for department: ${departmentCode}`)
    }

    const result = await this.verifyStudent(studentId, verifierCode, {
      useCache: false,
      forceRefresh: true,
    })
    const applied = await this.applyVerificationResult(approvalId, result)
    return { result, applied }
  }

  /**
   * Run auto-verification for every pending approval on a clearance request.
   */
  async processRequestVerification(requestId) {
    const request = await prisma.clearanceRequest.findUnique({
      where: { id: requestId },
      select: { id: true, studentId: true, blocked: true },
    })

    if (!request) {
      throw new Error(`Clearance request not found: ${requestId}`)
    }

    if (request.blocked) {
      return { skipped: true, reason: 'REQUEST_BLOCKED', requestId }
    }

    const approvals = await prisma.clearanceApproval.findMany({
      where: { requestId, status: 'PENDING' },
      include: { department: { select: { code: true } } },
    })

    emitVerificationStarted({ studentId: request.studentId, requestId })

    const outcomes = []

    for (const approval of approvals) {
      const verifierCode = DEPT_CODE_TO_VERIFIER[approval.department.code]
      if (!verifierCode) {
        outcomes.push({ approvalId: approval.id, skipped: true, reason: 'NO_VERIFIER' })
        continue
      }

      try {
        const result = await this.verifyStudent(request.studentId, verifierCode, {
          useCache: false,
          forceRefresh: true,
        })
        const applied = await this.applyVerificationResult(approval.id, result)

        emitVerificationStatusChanged({
          studentId: request.studentId,
          requestId,
          approvalId: approval.id,
          departmentCode: approval.department.code,
          status: applied.approval?.status,
          verificationStatus: result.verificationStatus,
        })

        outcomes.push({ approvalId: approval.id, result, applied })
      } catch (error) {
        outcomes.push({ approvalId: approval.id, error: error.message })
      }
    }

    emitVerificationCompleted({ studentId: request.studentId, requestId, outcomes })

    return { requestId, outcomes }
  }

  /**
   * Verify multiple students in bulk with parallel processing
   * @param {string[]} studentIds - Array of student IDs
   * @param {object} options - Bulk verification options
   * @returns {Promise<object>} Bulk verification job result
   */
  async bulkVerifyStudents(studentIds, options = {}) {
    const {
      batchSize = AutoVerificationService.CONFIG.BULK_BATCH_SIZE,
      concurrency = AutoVerificationService.CONFIG.BULK_CONCURRENCY,
      departmentCode = null // null means all departments
    } = options

    const jobId = this._generateJobId()
    const totalStudents = studentIds.length
    const departments = departmentCode 
      ? [departmentCode] 
      : Object.values(AutoVerificationService.DEPARTMENTS)

    // Create job tracking
    const job = {
      jobId,
      studentIds,
      status: 'PROCESSING',
      totalStudents,
      processedStudents: 0,
      results: {
        autoApproved: 0,
        needsReview: 0,
        rejected: 0,
        blocked: 0
      },
      startedAt: new Date(),
      completedAt: null,
      errors: []
    }

    // Process in batches to avoid memory issues
    const batches = this._createBatches(studentIds, batchSize)
    
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i]
      
      // Process batch with concurrency limit
      await this._processBatchWithConcurrency(batch, departments, concurrency, job)
      
      // Update progress
      job.processedStudents = Math.min((i + 1) * batchSize, totalStudents)
      
      // Emit progress event (would be connected to WebSocket in real implementation)
      this._emitProgressEvent(job)
    }

    // Mark job as completed
    job.status = 'COMPLETED'
    job.completedAt = new Date()

    emitBulkCompleted({
      jobId: job.jobId,
      status: job.status,
      total: job.totalStudents,
      processed: job.processedStudents,
      results: job.results,
    })

    // Create audit log for bulk operation
    await this._createAuditLog(
      null, // No specific student for bulk operations
      'BULK_VERIFICATION',
      'BULK_PROCESSING_COMPLETED',
      {
        jobId,
        totalStudents,
        results: job.results,
        durationMs: job.completedAt - job.startedAt
      }
    )

    return job
  }

  /**
   * Get comprehensive verification status for a student across all departments
   * @param {string} studentId - Student ID
   * @returns {Promise<object>} Comprehensive verification status
   */
  async getVerificationStatus(studentId) {
    // Check if student exists
    const student = await prisma.student.findUnique({
      where: { id: studentId },
      select: { id: true, name: true, department: true }
    })

    if (!student) {
      throw new Error(`Student not found: ${studentId}`)
    }

    // Get verification results for all departments
    const departmentResults = {}
    const allDepartments = Object.values(AutoVerificationService.DEPARTMENTS)
    
    for (const deptCode of allDepartments) {
      try {
        const result = await this.verifyStudent(studentId, deptCode, { useCache: true })
        departmentResults[deptCode] = result
      } catch (error) {
        departmentResults[deptCode] = {
          verificationStatus: AutoVerificationService.VERIFICATION_STATUS.REJECTED,
          error: error.message,
          verifiedAt: new Date(),
          needsManualReview: true,
          reviewReasons: [`Verification failed: ${error.message}`]
        }
      }
    }

    // Determine overall status
    const overallStatus = this._computeOverallStatus(departmentResults)

    // Check for laptop security blocks
    const laptopBlock = await this._checkLaptopSecurityBlock(studentId)

    return {
      studentId,
      studentName: student.name,
      studentDepartment: student.department,
      overallStatus: laptopBlock ? 'BLOCKED' : overallStatus,
      laptopBlock,
      departmentResults,
      retrievedAt: new Date()
    }
  }

  /**
   * Get department-specific verifier instance
   * @private
   */
  _getDepartmentVerifier(departmentCode) {
    switch (departmentCode) {
      case AutoVerificationService.DEPARTMENTS.REGISTRAR:
        return new RegistrarVerifier()
      case AutoVerificationService.DEPARTMENTS.LIBRARY:
        return new LibraryVerifier()
      case AutoVerificationService.DEPARTMENTS.FINANCE:
        return new FinanceVerifier()
      case AutoVerificationService.DEPARTMENTS.DORMITORY:
        return new DormitoryVerifier()
      case AutoVerificationService.DEPARTMENTS.STUDENT_AFFAIRS:
        return new StudentAffairsVerifier()
      case AutoVerificationService.DEPARTMENTS.LAPTOP_SECURITY:
        return new LaptopSecurityVerifier()
      default:
        return null
    }
  }

  /**
   * Execute function with retry logic
   * @private
   */
  async _executeWithRetry(fn, description, retries = AutoVerificationService.CONFIG.MAX_RETRIES) {
    let lastError
    
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        return await Promise.race([
          fn(),
          new Promise((_, reject) => 
            setTimeout(() => reject(new Error(`Timeout after ${AutoVerificationService.CONFIG.QUERY_TIMEOUT_MS}ms`)), 
            AutoVerificationService.CONFIG.QUERY_TIMEOUT_MS)
          )
        ])
      } catch (error) {
        lastError = error
        
        if (attempt < retries) {
          // Exponential backoff
          const delay = AutoVerificationService.CONFIG.RETRY_DELAY_MS * Math.pow(2, attempt - 1)
          await new Promise(resolve => setTimeout(resolve, delay))
        }
      }
    }
    
    throw new Error(`Failed after ${retries} retries: ${description}. Last error: ${lastError?.message}`)
  }

  /**
   * Check if Redis is available
   * @private
   */
  _isRedisAvailable() {
    return redis && redis.status === 'ready'
  }

  /**
   * Get cached verification result
   * @private
   */
  async _getCachedVerification(studentId, departmentCode) {
    const cacheKey = `verification:${studentId}:${departmentCode}`
    
    try {
      // 1. Try Redis first (L1 Cache) - only if available
      if (this._isRedisAvailable()) {
        const redisData = await redis.get(cacheKey)
        if (redisData) {
          return {
            ...JSON.parse(redisData),
            cached: true,
            cacheSource: 'redis'
          }
        }
      }

      // 2. Fallback to Database (L2 Cache)
      const cacheEntry = await prisma.verificationCache.findUnique({
        where: {
          studentId_departmentCode: {
            studentId,
            departmentCode
          }
        }
      })

      if (cacheEntry && cacheEntry.expiresAt > new Date()) {
        const result = {
          ...cacheEntry.verificationResult,
          cached: true,
          cachedAt: cacheEntry.verifiedAt,
          expiresAt: cacheEntry.expiresAt,
          cacheSource: 'db'
        }

        // Backfill Redis if available
        if (this._isRedisAvailable()) {
          const ttlSeconds = Math.max(0, Math.floor((cacheEntry.expiresAt.getTime() - Date.now()) / 1000))
          if (ttlSeconds > 0) {
            await redis.setex(cacheKey, ttlSeconds, JSON.stringify(cacheEntry.verificationResult))
          }
        }

        return result
      }
    } catch (error) {
      // Cache miss or error - proceed with fresh verification
      console.warn(`Cache error for ${studentId}/${departmentCode}:`, error.message)
    }
    
    return null
  }

  /**
   * Cache verification result
   * @private
   */
  async _cacheVerificationResult(studentId, departmentCode, result) {
    const cacheKey = `verification:${studentId}:${departmentCode}`
    const ttlHours = AutoVerificationService.CONFIG.CACHE_TTL_HOURS
    const ttlSeconds = ttlHours * 3600

    try {
      // 1. Cache in Redis if available
      if (this._isRedisAvailable()) {
        await redis.setex(cacheKey, ttlSeconds, JSON.stringify(result))
      }

      // 2. Cache in Database
      const expiresAt = new Date()
      expiresAt.setHours(expiresAt.getHours() + ttlHours)

      await prisma.verificationCache.upsert({
        where: {
          studentId_departmentCode: {
            studentId,
            departmentCode
          }
        },
        create: {
          studentId,
          departmentCode,
          verificationResult: result,
          verificationStatus: result.verificationStatus,
          verifiedAt: new Date(),
          expiresAt
        },
        update: {
          verificationResult: result,
          verificationStatus: result.verificationStatus,
          verifiedAt: new Date(),
          expiresAt
        }
      })
    } catch (error) {
      console.warn(`Failed to cache verification result:`, error.message)
      // Don't throw - caching is non-critical
    }
  }

  /**
   * Create audit log entry
   * @private
   */
  async _createAuditLog(studentId, departmentCode, action, data) {
    try {
      await prisma.verificationAuditLog.create({
        data: {
          studentId,
          departmentCode,
          action,
          verificationData: data,
          createdAt: new Date()
        }
      })
    } catch (error) {
      console.warn(`Failed to create audit log:`, error.message)
      // Don't throw - audit logging is important but shouldn't break verification
    }
  }

  /**
   * Generate unique job ID
   * @private
   */
  _generateJobId() {
    return `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  }

  /**
   * Create batches from array
   * @private
   */
  _createBatches(array, batchSize) {
    const batches = []
    for (let i = 0; i < array.length; i += batchSize) {
      batches.push(array.slice(i, i + batchSize))
    }
    return batches
  }

  /**
   * Process batch with concurrency limit
   * @private
   */
  async _processBatchWithConcurrency(batch, departments, concurrency, job) {
    const promises = []
    
    for (const studentId of batch) {
      for (const deptCode of departments) {
        // Add to promises array
        promises.push(
          (async () => {
            try {
              const result = await this.verifyStudent(studentId, deptCode, { useCache: false })
              
              // Update job results
              switch (result.verificationStatus) {
                case AutoVerificationService.VERIFICATION_STATUS.AUTO_APPROVED:
                  job.results.autoApproved++
                  break
                case AutoVerificationService.VERIFICATION_STATUS.NEEDS_REVIEW:
                  job.results.needsReview++
                  break
                case AutoVerificationService.VERIFICATION_STATUS.REJECTED:
                  job.results.rejected++
                  break
                case AutoVerificationService.VERIFICATION_STATUS.BLOCKED:
                  job.results.blocked++
                  break
              }
            } catch (error) {
              job.errors.push({
                studentId,
                departmentCode: deptCode,
                error: error.message,
                timestamp: new Date()
              })
            }
          })()
        )

        // Apply concurrency limit
        if (promises.length >= concurrency) {
          await Promise.all(promises)
          promises.length = 0
        }
      }
    }

    // Process any remaining promises
    if (promises.length > 0) {
      await Promise.all(promises)
    }
  }

  /**
   * Emit progress event
   * @private
   */
  _emitProgressEvent(job) {
    const progress =
      job.totalStudents > 0 ? (job.processedStudents / job.totalStudents) * 100 : 0
    emitBulkProgress({
      jobId: job.jobId,
      status: job.status,
      total: job.totalStudents,
      processed: job.processedStudents,
      percentage: Math.round(progress),
      phase: 'verifying',
    })
  }

  /**
   * Compute overall verification status from department results
   * @private
   */
  _computeOverallStatus(departmentResults) {
    const statuses = Object.values(departmentResults).map(r => r.verificationStatus)
    
    if (statuses.includes(AutoVerificationService.VERIFICATION_STATUS.BLOCKED)) {
      return 'BLOCKED'
    }
    
    if (statuses.includes(AutoVerificationService.VERIFICATION_STATUS.REJECTED)) {
      return 'REJECTED'
    }
    
    if (statuses.includes(AutoVerificationService.VERIFICATION_STATUS.NEEDS_REVIEW)) {
      return 'NEEDS_REVIEW'
    }
    
    if (statuses.every(s => s === AutoVerificationService.VERIFICATION_STATUS.AUTO_APPROVED)) {
      return 'AUTO_APPROVED'
    }
    
    return 'PENDING'
  }

  /**
   * Check for laptop security blocks
   * @private
   */
  async _checkLaptopSecurityBlock(studentId) {
    try {
      // Get user associated with student
      const user = await prisma.user.findFirst({
        where: { studentId },
        select: { id: true }
      })

      if (!user) {
        return null
      }

      // Check for LOST or STOLEN laptops
      const blockedLaptop = await prisma.laptop.findFirst({
        where: {
          ownerId: user.id,
          securityStatus: { in: ['LOST', 'STOLEN'] }
        },
        select: { id: true, serialNumber: true, securityStatus: true }
      })

      if (blockedLaptop) {
        return {
          blocked: true,
          laptopId: blockedLaptop.id,
          serialNumber: blockedLaptop.serialNumber,
          securityStatus: blockedLaptop.securityStatus,
          reason: `Laptop security status: ${blockedLaptop.securityStatus}`
        }
      }

      return null
    } catch (error) {
      console.warn(`Failed to check laptop security:`, error.message)
      return null
    }
  }

  /**
   * Recompute parent ClearanceRequest status from department approval outcomes.
   */
  async recomputeRequestStatus(requestId) {
    const approvals = await prisma.clearanceApproval.findMany({
      where: { requestId },
      select: { status: true },
    })

    const anyRejected = approvals.some((a) => a.status === 'REJECTED')
    const anyHold = approvals.some((a) => a.status === 'HOLD')
    const allResolved = approvals.every((a) => a.status === 'APPROVED' || a.status === 'SKIPPED')
    const anyApproved = approvals.some((a) => a.status === 'APPROVED' || a.status === 'SKIPPED')

    let newStatus = 'PENDING'
    if (anyRejected) newStatus = 'REJECTED'
    else if (anyHold) newStatus = 'PARTIALLY_CLEARED'
    else if (allResolved) newStatus = 'CLEARED'
    else if (anyApproved) newStatus = 'PARTIALLY_CLEARED'

    await prisma.clearanceRequest.update({
      where: { id: requestId },
      data: { status: newStatus },
    })

    return newStatus
  }
}

// Export a singleton instance for use across the app
export const autoVerificationService = new AutoVerificationService()