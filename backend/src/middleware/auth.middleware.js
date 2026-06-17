import jwt from 'jsonwebtoken'
import pool from '../lib/db.js'

const JWT_SECRET = process.env.JWT_SECRET || 'aastusecretkey123'

export const protect = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1]
  if (!token) return res.status(401).json({ message: 'No token provided' })

  try {
    const decoded = jwt.verify(token, JWT_SECRET)
    req.user = decoded
    next()
  } catch {
    res.status(401).json({ message: 'Invalid token' })
  }
}

export const allowRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    console.warn(`Access denied: user role="${req.user.role}" not in [${roles.join(', ')}]`)
    return res.status(403).json({ message: `Access denied: your role is "${req.user.role}"` })
  }
  next()
}

/**
 * Middleware factory: verifies that the authenticated officer is assigned to
 * the department specified by `req.params[paramName]` (default: "deptId").
 * Can also validate via "approvalId" by checking the approval's department.
 * ADMIN users bypass this check. Requirements: 10.1, 10.2, 10.5.
 */
export const requireDepartmentAssignment = (paramName = 'deptId', type = 'deptId') => async (req, res, next) => {
  if (req.user.role === 'ADMIN') return next()

  const id = req.params[paramName]
  if (!id) return res.status(400).json({ message: `${paramName} is required` })

  try {
    let deptId = id

    if (type === 'approvalId') {
      const approvalRes = await pool.query(
        'SELECT "departmentId" FROM clearance_approvals WHERE id = $1',
        [id]
      )
      if (approvalRes.rows.length === 0) {
        return res.status(404).json({ message: 'Clearance approval not found' })
      }
      deptId = approvalRes.rows[0].departmentId
    }

    const result = await pool.query(
      `SELECT id FROM department_assignments WHERE "departmentId" = $1 AND "userId" = $2`,
      [deptId, req.user.id]
    )
    if (result.rows.length === 0) {
      return res.status(403).json({ message: 'Access denied: you are not assigned to this department' })
    }
    next()
  } catch (err) {
    console.error('DEPARTMENT ASSIGNMENT CHECK ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

/**
 * Middleware: attaches `req.user.assignedDepartmentIds` — the list of department IDs
 * this officer is assigned to. ADMIN gets null (no restriction). Requirements: 10.1, 10.2.
 */
export const attachDepartmentScope = async (req, res, next) => {
  if (req.user.role === 'ADMIN') {
    req.user.assignedDepartmentIds = null // null means unrestricted
    return next()
  }

  try {
    const result = await pool.query(
      `SELECT "departmentId" FROM department_assignments WHERE "userId" = $1`,
      [req.user.id]
    )
    req.user.assignedDepartmentIds = result.rows.map(r => r.departmentId)
    next()
  } catch (err) {
    console.error('ATTACH DEPARTMENT SCOPE ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}