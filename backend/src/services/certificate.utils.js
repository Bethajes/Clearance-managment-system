/**
 * Pure utility functions for certificate data — no side effects, no DB.
 * Extracted so they can be tested independently of Prisma.
 */

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/**
 * Formats a Date (or date-parseable value) as "DD MMMM YYYY".
 * @param {Date|string|number} date
 * @returns {string}
 */
export function formatDate(date) {
  const d = new Date(date)
  const day = d.getDate()
  const month = MONTH_NAMES[d.getMonth()]
  const year = d.getFullYear()
  return `${day} ${month} ${year}`
}

/**
 * Builds the structured data object required to render a clearance certificate.
 * Pure function — no side effects.
 *
 * @param {object} params
 * @param {string} params.studentName
 * @param {string} params.studentId
 * @param {string} params.department
 * @param {Date|string} params.completionDate
 * @returns {{ studentName: string, studentId: string, department: string, completionDate: string, title: string, universityName: string }}
 */
export function buildCertificateData({ studentName, studentId, department, completionDate }) {
  return {
    studentName,
    studentId,
    department,
    completionDate: formatDate(completionDate),
    title: 'CLEARANCE COMPLETION CERTIFICATE',
    universityName: 'Addis Ababa Science and Technology University',
  }
}
