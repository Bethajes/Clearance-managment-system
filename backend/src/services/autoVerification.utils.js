/**
 * Shared auto-verification helpers (pure functions — safe for tests and pool adapters).
 */

export const SYSTEM_USER_EMAIL = 'system@aastu.edu'

/** Maps clearance_departments.code → verifier department code */
export const DEPT_CODE_TO_VERIFIER = {
  REGISTRAR: 'REGISTRAR',
  LIBRARY: 'LIBRARY',
  FINANCE: 'FINANCE',
  DORMITORY: 'DORMITORY',
  STUDENT_AFFAIRS: 'STUDENT_AFFAIRS',
  LAPTOP_SECURITY: 'LAPTOP_SECURITY',
}

/**
 * Compute manual-review queue priority (0 = none, higher = more urgent).
 * @param {object} result - Verification result
 * @returns {number}
 */
export function computeReviewPriority(result) {
  if (!result?.needsManualReview) return 0

  let priority = 40
  const reasons = result.reviewReasons ?? []
  priority += Math.min(reasons.length * 10, 30)

  const criteria = result.verificationCriteria ?? []
  const failCount = criteria.filter((c) => c.status === 'FAIL').length
  priority += failCount * 15

  const hasCritical = criteria.some(
    (c) =>
      c.status === 'FAIL' &&
      /critical|overdue|stolen|lost|unpaid|unresolved/i.test(`${c.criterion} ${c.details ?? ''}`)
  )
  if (hasCritical) priority += 20

  return Math.min(priority, 100)
}

/**
 * Attach reviewPriority to a verification result for queue ordering.
 */
export function enrichVerificationResult(result) {
  return {
    ...result,
    reviewPriority: computeReviewPriority(result),
  }
}

/**
 * Build clearance_approvals update fields from a verification result.
 * @param {object} result
 * @param {string|null} systemUserId
 */
export function buildApprovalUpdateData(result, systemUserId) {
  const enriched = enrichVerificationResult(result)

  const base = {
    verificationStatus: result.verificationStatus,
    verificationResult: enriched,
    verificationFailureReasons: result.reviewReasons ?? [],
    reviewReasons: result.reviewReasons ?? [],
    verifiedAt: result.verifiedAt ?? new Date(),
    needsManualReview: Boolean(result.needsManualReview),
    autoApproved: Boolean(result.autoApproved),
  }

  if (result.verificationStatus === 'AUTO_APPROVED' && result.autoApproved) {
    return {
      ...base,
      status: 'APPROVED',
      approverId: systemUserId,
      actedAt: new Date(),
      comment: 'Automatically approved — all verification criteria met',
      issueType: null,
      issueDescription: null,
    }
  }

  if (result.needsManualReview) {
    const reasons = result.reviewReasons ?? []
    return {
      ...base,
      status: 'PENDING',
      approverId: null,
      actedAt: null,
      issueType: reasons.length ? 'AUTO_VERIFICATION_REVIEW' : null,
      issueDescription: reasons.length ? reasons.join('; ') : null,
    }
  }

  if (result.verificationStatus === 'BLOCKED') {
    const blocking = result.blockingIssues ?? []
    return {
      ...base,
      needsManualReview: false,
      verificationFailureReasons: blocking,
      reviewReasons: blocking,
    }
  }

  return base
}
