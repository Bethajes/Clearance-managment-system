import { Router } from 'express'
import { protect, allowRoles, attachDepartmentScope } from '../middleware/auth.middleware.js'
import holdEvidenceUpload from '../middleware/holdEvidenceUpload.js'
import {
  getStudentHolds,
  placeHold,
  removeHold,
  markHoldResolved,
  approveHoldResolution,
  updateHold,
  getDepartmentHoldsQueue,
  getActiveHolds,
  addOfficerNote,
  bulkHoldAction,
  uploadHoldEvidence,
} from '../controllers/holds.controller.js'

const router = Router()

const OFFICER_ROLES = [
  'LIBRARY_OFFICER',
  'FINANCE_OFFICER',
  'DORM_OFFICER',
  'REGISTRAR_OFFICER',
  'DEPARTMENT_OFFICER',
  'LAPTOP_SECURITY_OFFICER',
  'ADMIN',
]

router.get(
  '/student/:studentId',
  protect,
  allowRoles('STUDENT', 'GUARD', ...OFFICER_ROLES),
  getStudentHolds
)

router.post('/', protect, allowRoles(...OFFICER_ROLES), placeHold)

router.post('/notes', protect, allowRoles(...OFFICER_ROLES), addOfficerNote)

router.post('/bulk', protect, allowRoles(...OFFICER_ROLES), bulkHoldAction)

router.post(
  '/evidence',
  protect,
  allowRoles(...OFFICER_ROLES),
  holdEvidenceUpload.single('evidence'),
  uploadHoldEvidence
)

router.delete('/:holdId', protect, allowRoles(...OFFICER_ROLES), removeHold)

router.post('/:holdId/mark-resolved', protect, allowRoles(...OFFICER_ROLES), markHoldResolved)

router.post('/:holdId/approve-resolution', protect, allowRoles(...OFFICER_ROLES), approveHoldResolution)

router.patch('/:holdId', protect, allowRoles(...OFFICER_ROLES), updateHold)

router.get('/department/:deptId', protect, allowRoles(...OFFICER_ROLES), getDepartmentHoldsQueue)

router.get('/active', protect, allowRoles(...OFFICER_ROLES), attachDepartmentScope, getActiveHolds)

export default router
