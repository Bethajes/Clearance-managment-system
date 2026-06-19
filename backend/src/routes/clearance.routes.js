import { Router } from 'express'
import multer from 'multer'
import { protect, allowRoles, requireDepartmentAssignment, attachDepartmentScope } from '../middleware/auth.middleware.js'
import {
  initiateRequest,
  getStatus,
  getDepartmentQueue,
  approveRequest,
  rejectRequest,
  holdRequest,
  resetRequest,
  listDepartments,
  createDepartment,
  updateDepartment,
  assignOfficer,
  unassignOfficer,
  getAnalytics,
  listAllRequests,
  getCertificate,
  bulkInitiateAutoVerify,
  getBulkJobStatus,
  searchStudents,
  triggerReVerification,
  getVerificationAuditLogs,
  overrideAutoVerification,
  getNotificationPreferencesHandler,
  updateNotificationPreferenceHandler,
} from '../controllers/clearance.controller.js'

const router = Router()

// Multer for optional CSV file uploads on the bulk endpoint (memory storage — CSV files are small)
const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = file.mimetype === 'text/csv' ||
      file.originalname.toLowerCase().endsWith('.csv')
    if (!ok) return cb(new Error('Only CSV files are allowed for bulk upload'))
    cb(null, true)
  },
})

const OFFICER_ROLES = [
  'LIBRARY_OFFICER',
  'FINANCE_OFFICER',
  'DORM_OFFICER',
  'REGISTRAR_OFFICER',
  'DEPARTMENT_OFFICER',
  'LAPTOP_SECURITY_OFFICER',
  'ADMIN',
]

// Notification preferences (all authenticated roles)
router.get(
  '/notifications/preferences',
  protect,
  allowRoles('STUDENT', 'ADMIN', ...OFFICER_ROLES),
  getNotificationPreferencesHandler
)
router.put(
  '/notifications/preferences',
  protect,
  allowRoles('STUDENT', 'ADMIN', ...OFFICER_ROLES),
  updateNotificationPreferenceHandler
)

// Student endpoints
router.post('/initiate', protect, allowRoles('STUDENT'), initiateRequest)
router.get(/\/status\/(.+)/, protect, allowRoles('STUDENT', 'GUARD', ...OFFICER_ROLES), (req, res, next) => {
  req.params.studentId = req.params[0]
  next()
}, getStatus)
router.get('/certificate/:requestId', protect, allowRoles(...OFFICER_ROLES, 'STUDENT'), getCertificate)

// Officer / Admin endpoints
// requireDepartmentAssignment enforces DB-level department scope (Req 10.1, 10.2, 10.5)
router.get('/department/:deptId/queue', protect, allowRoles(...OFFICER_ROLES), requireDepartmentAssignment('deptId'), getDepartmentQueue)
router.post('/approve/:approvalId', protect, allowRoles(...OFFICER_ROLES), requireDepartmentAssignment('approvalId', 'approvalId'), approveRequest)
router.post('/reject/:approvalId', protect, allowRoles(...OFFICER_ROLES), requireDepartmentAssignment('approvalId', 'approvalId'), rejectRequest)
router.post('/hold/:approvalId', protect, allowRoles(...OFFICER_ROLES), requireDepartmentAssignment('approvalId', 'approvalId'), holdRequest)

// Bulk clearance initiation (admin only, Property 8)
router.post('/auto-verify/bulk', protect, allowRoles('ADMIN'), csvUpload.single('file'), bulkInitiateAutoVerify)
router.get('/auto-verify/job/:jobId', protect, allowRoles('ADMIN'), getBulkJobStatus)
router.get(
  '/auto-verify/audit-logs',
  protect,
  allowRoles('ADMIN', ...OFFICER_ROLES, 'STUDENT'),
  attachDepartmentScope,
  getVerificationAuditLogs
)
router.post(
  /\/auto-verify\/reverify\/(.+)/,
  protect,
  allowRoles('STUDENT', 'ADMIN', ...OFFICER_ROLES),
  (req, res, next) => {
    req.params.studentId = req.params[0]
    next()
  },
  triggerReVerification
)
router.post(
  '/auto-verify/override/:approvalId',
  protect,
  allowRoles(...OFFICER_ROLES),
  requireDepartmentAssignment('approvalId', 'approvalId'),
  overrideAutoVerification
)

// Student search across central database (Requirements 3.5, 4.5)
router.get('/students/search', protect, allowRoles('ADMIN', ...OFFICER_ROLES), searchStudents)

// Admin-only endpoints
router.post('/reset/:requestId', protect, allowRoles('ADMIN'), resetRequest)
router.get('/departments', protect, allowRoles('ADMIN', ...OFFICER_ROLES), listDepartments)
router.post('/departments', protect, allowRoles('ADMIN'), createDepartment)
router.patch('/departments/:deptId', protect, allowRoles('ADMIN'), updateDepartment)
router.post('/departments/:deptId/assign', protect, allowRoles('ADMIN'), assignOfficer)
router.delete('/departments/:deptId/assign/:userId', protect, allowRoles('ADMIN'), unassignOfficer)
router.get('/analytics', protect, allowRoles('ADMIN', ...OFFICER_ROLES), attachDepartmentScope, getAnalytics)
router.get('/requests', protect, allowRoles('ADMIN', ...OFFICER_ROLES), attachDepartmentScope, listAllRequests)

export default router
