import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import pool from '../lib/db.js'
import crypto from 'crypto'
import { isInstitutionalEmail, generateOTP, generateOTPExpiry, generateOtpToken, verifyOtpToken } from '../lib/authUtils.js'
import { sendVerificationEmail, sendOtpEmail } from '../lib/email.service.js'

const JWT_SECRET = process.env.JWT_SECRET || 'aastusecretkey123'

const isUndefinedTable = (err) =>
  err && (err.code === '42P01' || /relation .* does not exist/i.test(err.message || ''))

async function findUserByEmail(email) {
  const r = await pool.query(`SELECT * FROM "User" WHERE "email" = $1`, [email])
  return r.rows[0] || null
}

export const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body
  const userId = req.user.id

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ message: 'Current password and new password are required' })
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ message: 'New password must be at least 6 characters' })
  }

  try {
    const result = await pool.query(`SELECT "id", "password" FROM "User" WHERE "id" = $1`, [userId])
    const user = result.rows[0]
    if (!user) return res.status(404).json({ message: 'User not found' })

    const valid = await bcrypt.compare(currentPassword, user.password)
    if (!valid) return res.status(401).json({ message: 'Current password is incorrect' })

    const hashed = await bcrypt.hash(newPassword, 10)
    await pool.query(`UPDATE "User" SET "password" = $1 WHERE "id" = $2`, [hashed, userId])

    return res.json({ message: 'Password changed successfully' })
  } catch (err) {
    console.error('CHANGE PASSWORD ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

export const checkEmail = async (req, res) => {
  const { email } = req.query
  const student_id = req.query.student_id ? String(req.query.student_id).trim() : null
  
  if (!email || String(email).trim() === '') {
    return res.status(400).json({ message: 'Email is required' })
  }

  if (!isInstitutionalEmail(email)) {
    return res.json({ available: false, reason: 'not_institutional' })
  }

  try {
    // Skip availability check for the global test email
    if (email.toLowerCase() === 'bethelberi@gmail.com') {
      return res.json({ available: true })
    }

    // Check if the email is taken by another account.
    // An email is "taken" if it exists in the User table AND:
    // 1. It is associated with a different studentId, OR
    // 2. It is associated with a non-student account (studentId is NULL)
    const userCheck = await pool.query(
      `SELECT "id" FROM "User" 
       WHERE "email" = $1 
       AND ("studentId" IS NULL ${student_id ? 'OR "studentId" != $2' : ''})`,
      student_id ? [email, student_id] : [email]
    )
    
    if (userCheck.rows.length > 0) {
      return res.json({ available: false, reason: 'taken' })
    }

    const studentCheck = await pool.query(
      `SELECT "id" FROM "Student" 
       WHERE "email" = $1 AND "isActivated" = true
       ${student_id ? ' AND "id" != $2' : ''}`,
      student_id ? [email, student_id] : [email]
    )
    if (studentCheck.rows.length > 0) {
      return res.json({ available: false, reason: 'taken' })
    }

    return res.json({ available: true })
  } catch (err) {
    console.error('CHECK EMAIL ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

export const register = async (req, res) => {
  return res.status(410).json({ message: 'Manual student registration is no longer available. Please use the activation flow.' })
}

export const login = async (req, res) => {
  const { email, password, username } = req.body
  const loginIdentifier = username || email

  console.log('LOGIN attempt for:', loginIdentifier)

  try {
    if (!loginIdentifier || !password) {
      return res.status(400).json({ message: 'Credentials and password are required' })
    }

    // Search for user by username, email, or student ID (case-insensitive)
    const userResult = await pool.query(
      `SELECT u.*, s."isActivated" AS "isActivated", s."photo" AS "studentPhoto", s."department" AS "studentDepartment"
       FROM "User" u
       LEFT JOIN "Student" s ON u."studentId" = s."id"
       WHERE LOWER(u.username) = LOWER($1) 
          OR LOWER(u.email) = LOWER($1) 
          OR LOWER(u."studentId") = LOWER($1)
          OR LOWER(s.username) = LOWER($1) 
          OR LOWER(s.email) = LOWER($1)
          OR LOWER(s.id) = LOWER($1)`,
      [loginIdentifier]
    )
    const user = userResult.rows[0]

    if (!user) {
      // Check if it's an unactivated student to provide a better error message
      const studentOnlyResult = await pool.query(
        `SELECT "id", "isActivated" FROM "Student" WHERE LOWER("id") = LOWER($1) OR LOWER("username") = LOWER($1)`,
        [loginIdentifier]
      )
      if (studentOnlyResult.rows.length > 0) {
        if (!studentOnlyResult.rows[0].isActivated) {
          console.log('Login failed: Student not activated:', loginIdentifier)
          return res.status(401).json({ message: 'Account not activated. Please activate your account first.' })
        }
      }

      console.log('User not found for:', loginIdentifier)
      return res.status(401).json({ message: 'Invalid credentials' })
    }

    console.log('User found:', { id: user.id, username: user.username, role: user.role, hasPassword: !!user.password })

    if (user.role === 'STUDENT' && !user.isActivated) {
      console.log('Student account not activated:', loginIdentifier)
      return res.status(401).json({ message: 'Invalid credentials' })
    }

    const valid = await bcrypt.compare(password, user.password)
    if (!valid) {
      console.log('Invalid password for:', loginIdentifier)
      return res.status(401).json({ message: 'Invalid credentials' })
    }

    console.log('Login successful for:', loginIdentifier)
    const token = jwt.sign(
      { id: user.id, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    )
    return res.json({ 
      token, 
      user: { 
        id: user.id, 
        name: user.name, 
        role: user.role, 
        email: user.email, 
        studentId: user.studentId || null,
        photo: user.studentPhoto || null,
        department: user.studentDepartment || null,
      } 
    })
  } catch (err) {
    console.error('LOGIN ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

export const activateStudent = async (req, res) => {
  const student_id = req.body.student_id ? String(req.body.student_id).trim() : null
  try {
    if (!student_id) {
      return res.status(400).json({ message: 'student_id is required' })
    }

    const result = await pool.query(
      `SELECT "id", "name", "photo", "department", "username", "isActivated" FROM "Student" WHERE "id" = $1`,
      [student_id]
    )
    const student = result.rows[0]

    if (!student) {
      return res.status(404).json({ message: 'Student not found' })
    }
    if (student.isActivated) {
      return res.status(409).json({ message: 'Account already activated' })
    }

    return res.json({
      name: student.name,
      photo: student.photo,
      department: student.department,
      username: student.username,
    })
  } catch (err) {
    console.error('ACTIVATE STUDENT ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

export const setPassword = async (req, res) => {
  const { otpToken, password } = req.body
  const student_id = req.body.student_id ? String(req.body.student_id).trim() : null

  try {
    if (!student_id || !otpToken || !password) {
      return res.status(400).json({ message: 'student_id, otpToken, and password are required' })
    }

    // Verify the OTP token and ensure it belongs to this student
    const tokenPayload = verifyOtpToken(otpToken)
    if (!tokenPayload || String(tokenPayload.studentId).trim() !== student_id) {
      return res.status(401).json({ message: 'Session expired, please verify your email again' })
    }

    if (password.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' })
    }

    const result = await pool.query(
      `SELECT "id", "name", "isActivated" FROM "Student" WHERE "id" = $1`,
      [student_id]
    )
    const student = result.rows[0]

    if (!student) {
      return res.status(404).json({ message: 'Student not found' })
    }
    if (student.isActivated) {
      return res.status(409).json({ message: 'Account already activated' })
    }

    const hashed = await bcrypt.hash(password, 10)
    const userId = crypto.randomUUID()

    // Normalize global test email to be unique in DB while going to the same inbox
    let saveEmail = tokenPayload.email
    const isGlobalTestEmail = saveEmail.toLowerCase() === 'bethelberi@gmail.com'
    if (isGlobalTestEmail) {
      // e.g. bethelberi+ETS02315@gmail.com
      const cleanId = student_id.replace(/\//g, '')
      saveEmail = `bethelberi+${cleanId}@gmail.com`
    }

    // Check for conflicting email usage in User table.
    // Allow the student to use the email if it's already linked to their own record.
    const existingUserResult = await pool.query(
      `SELECT "id", "studentId" FROM "User" WHERE "email" = $1`,
      [saveEmail]
    )
    
    const conflictingEmailUser = existingUserResult.rows.find((row) => row.studentId !== student_id)

    if (conflictingEmailUser) {
      return res.status(409).json({ message: 'Email already in use' })
    }

    const existingUserForStudent = existingUserResult.rows.find((row) => row.studentId === student_id)

    let userResult
    if (existingUserForStudent) {
      userResult = await pool.query(
        `UPDATE "User" SET "name" = $1, "email" = $2, "password" = $3, "role" = $4, "isVerified" = $5, "verificationCode" = NULL, "verificationCodeExpiry" = NULL
         WHERE "id" = $6
         RETURNING "id", "name", "role"`,
        [student.name, saveEmail, hashed, 'STUDENT', true, existingUserForStudent.id]
      )
    } else {
      userResult = await pool.query(
        `INSERT INTO "User" ("id", "name", "email", "password", "studentId", "role", "isVerified", "verificationCode", "verificationCodeExpiry")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING "id", "name", "role"`,
        [userId, student.name, saveEmail, hashed, student_id, 'STUDENT', true, null, null]
      )
    }

    await pool.query(
      `UPDATE "Student" SET "isActivated" = true, "email" = $1, "pendingEmail" = NULL, "password_hash" = $2 WHERE "id" = $3`,
      [saveEmail, hashed, student_id]
    )

    return res.status(201).json({
      message: 'Account created successfully. You can now log in.',
      user: userResult.rows[0],
    })
  } catch (err) {
    if (err.code === '23505') {
      if (err.constraint && err.constraint.includes('email')) {
        return res.status(409).json({ message: 'Email already in use' })
      }
      return res.status(409).json({ message: 'Account already exists' })
    }
    console.error('SET PASSWORD ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

export const sendOtp = async (req, res) => {
  const { email } = req.body
  const student_id = req.body.student_id ? String(req.body.student_id).trim() : null

  try {
    if (!student_id || !email) {
      return res.status(400).json({ message: 'student_id and email are required' })
    }

    const studentResult = await pool.query(
      `SELECT "id", "isActivated", "otpSentAt" FROM "Student" WHERE "id" = $1`,
      [student_id]
    )
    const student = studentResult.rows[0]
    if (!student) {
      return res.status(404).json({ message: 'Student not found' })
    }
    if (student.isActivated) {
      return res.status(409).json({ message: 'Account already activated' })
    }

    // Enforce 60-second cooldown between OTP sends
    const COOLDOWN_SECONDS = 60
    if (student.otpSentAt) {
      const secondsSinceLast = (Date.now() - new Date(student.otpSentAt).getTime()) / 1000
      if (secondsSinceLast < COOLDOWN_SECONDS) {
        const waitSeconds = Math.ceil(COOLDOWN_SECONDS - secondsSinceLast)
        return res.status(429).json({
          message: `Please wait ${waitSeconds} second${waitSeconds !== 1 ? 's' : ''} before requesting another code`,
          retryAfter: waitSeconds,
        })
      }
    }

    if (!isInstitutionalEmail(email)) {
      return res.status(400).json({ message: 'Only AASTU institutional emails are allowed' })
    }

    const isGlobalTestEmail = email.toLowerCase() === 'bethelberi@gmail.com'

    // Check User table for existing account with that email.
    // Allow the same student to reuse the email if it is already associated with their own stale account.
    if (!isGlobalTestEmail) {
      const userCheck = await pool.query(
        `SELECT "id" FROM "User" 
         WHERE "email" = $1 
         AND ("studentId" IS NULL OR "studentId" != $2)`,
        [email, student_id]
      )
      if (userCheck.rows.length > 0) {
        return res.status(409).json({ message: 'Email already in use' })
      }

      // Check Student table for existing activated record with that email.
      const studentEmailCheck = await pool.query(
        `SELECT "id" FROM "Student" WHERE "email" = $1 AND "isActivated" = true AND "id" != $2`,
        [email, student_id]
      )
      if (studentEmailCheck.rows.length > 0) {
        return res.status(409).json({ message: 'Email already in use' })
      }
    }

    const code = generateOTP()
    const expiry = generateOTPExpiry(5)

    await pool.query(
      `UPDATE "Student" SET "otpCode" = $1, "otpExpiry" = $2, "pendingEmail" = $3, "otpSentAt" = NOW() WHERE "id" = $4`,
      [code, expiry, email, student_id]
    )

    try {
      await sendOtpEmail(email, code)
    } catch (emailErr) {
      console.error('SEND OTP EMAIL ERROR:', emailErr)
      return res.status(500).json({ message: 'Failed to send verification email' })
    }

    return res.status(200).json({ message: 'OTP sent' })
  } catch (err) {
    console.error('SEND OTP ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

export const verifyOtp = async (req, res) => {
  const { code } = req.body
  const student_id = req.body.student_id ? String(req.body.student_id).trim() : null

  try {
    if (!student_id || !code) {
      return res.status(400).json({ message: 'student_id and code are required' })
    }

    const result = await pool.query(
      `SELECT "id", "name", "photo", "department", "username", "isActivated", "otpCode", "otpExpiry", "pendingEmail" FROM "Student" WHERE "id" = $1`,
      [student_id]
    )
    const student = result.rows[0]
    if (!student) {
      return res.status(404).json({ message: 'Student not found' })
    }
    if (student.isActivated) {
      return res.status(409).json({ message: 'Account already activated' })
    }

    if (!student.otpCode || student.otpCode !== String(code)) {
      return res.status(400).json({ message: 'Invalid verification code' })
    }
    if (!student.otpExpiry || new Date(student.otpExpiry) < new Date()) {
      return res.status(400).json({ message: 'Verification code has expired' })
    }

    // Clear OTP fields
    await pool.query(
      `UPDATE "Student" SET "otpCode" = NULL, "otpExpiry" = NULL WHERE "id" = $1`,
      [student_id]
    )

    const otpToken = generateOtpToken(student_id, student.pendingEmail)
    return res.status(200).json({
      otpToken,
      name: student.name,
      photo: student.photo,
      department: student.department,
      username: student.username,
    })
  } catch (err) {
    console.error('VERIFY OTP ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

export const forgotPassword = async (req, res) => {
  const { email } = req.body
  try {
    if (!email || String(email).trim() === '') {
      return res.status(400).json({ message: 'Email or Student ID is required' })
    }

    const input = String(email).trim().toLowerCase()

    // Look up activated Student by email OR student ID
    const studentResult = await pool.query(
      `SELECT "id", "email" FROM "Student" 
       WHERE ("email" = $1 OR "id" = $1) AND "isActivated" = true`,
      [input]
    )
    const student = studentResult.rows[0]
    if (!student) {
      return res.status(404).json({ message: 'No activated account found' })
    }

    // Look up linked User
    const userResult = await pool.query(
      `SELECT "id", "email" FROM "User" WHERE "studentId" = $1`,
      [student.id]
    )
    const user = userResult.rows[0]
    if (!user) {
      return res.status(404).json({ message: 'No linked user account found' })
    }

    // Generate 6-digit code with 15-minute expiry
    const code = String(Math.floor(100000 + Math.random() * 900000))
    const expiry = new Date(Date.now() + 15 * 60 * 1000)

    await pool.query(
      `UPDATE "User" SET "verificationCode" = $1, "verificationCodeExpiry" = $2 WHERE "id" = $3`,
      [code, expiry, user.id]
    )

    // Send to the email on file (which might be bethelberi+ID@gmail.com)
    await sendVerificationEmail(user.email, code)

    res.json({ message: 'Verification code sent to your registered email.' })
  } catch (err) {
    console.error('FORGOT PASSWORD ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}

export const resetPassword = async (req, res) => {
  const { email, code, newPassword } = req.body
  try {
    if (!email || String(email).trim() === '') {
      return res.status(400).json({ message: 'Email or Student ID is required' })
    }
    if (!code || String(code).trim() === '') {
      return res.status(400).json({ message: 'Verification code is required' })
    }
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters' })
    }

    const input = String(email).trim().toLowerCase()

    // Find student by email or ID
    const studentRes = await pool.query(
      `SELECT "id" FROM "Student" WHERE ("email" = $1 OR "id" = $1) AND "isActivated" = true`,
      [input]
    )
    const student = studentRes.rows[0]
    if (!student) {
      return res.status(404).json({ message: 'Account not found' })
    }

    // Find user by student ID
    const userResult = await pool.query(
      `SELECT "id", "verificationCode", "verificationCodeExpiry" FROM "User" WHERE "studentId" = $1`,
      [student.id]
    )
    const user = userResult.rows[0]

    if (!user || user.verificationCode !== String(code)) {
      return res.status(400).json({ message: 'Invalid verification code' })
    }
    if (!user.verificationCodeExpiry || new Date(user.verificationCodeExpiry) < new Date()) {
      return res.status(400).json({ message: 'Verification code has expired' })
    }

    const hashed = await bcrypt.hash(newPassword, 10)
    await pool.query(
      `UPDATE "User" SET "password" = $1, "verificationCode" = NULL, "verificationCodeExpiry" = NULL WHERE "id" = $2`,
      [hashed, user.id]
    )
    await pool.query(
      `UPDATE "Student" SET "password_hash" = $1 WHERE "id" = $2`,
      [hashed, student.id]
    )

    res.json({ message: 'Password reset successfully. You can now log in.' })
  } catch (err) {
    console.error('RESET PASSWORD ERROR:', err)
    res.status(500).json({ message: 'Server error', error: err.message })
  }
}
// make sure you study hard and understand the code above, it is important for your backend development skills.