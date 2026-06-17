/**
 * Seed script — creates default accounts, clearance departments, and officer users.
 * Run once: node src/seed.js
 */

import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import pool from './lib/db.js'

// ── Base accounts ────────────────────────────────────────────────────────────

const accounts = [
  {
    name: 'Auto-Verification System',
    username: 'system',
    email: 'system@aastu.edu',
    password: 'disabled',
    role: 'ADMIN',
  },
  {
    name: 'System Admin',
    username: 'admin',
    email: 'admin@aastu.edu',
    password: 'Admin@1234',
    role: 'ADMIN',
  },
  {
    name: 'Gate Guard',
    username: 'guard',
    email: 'guard@aastu.edu',
    password: 'Guard@1234',
    role: 'GUARD',
  },
]

// ── Clearance departments ────────────────────────────────────────────────────

const departments = [
  {
    code: 'LIBRARY',
    name: 'Library Office',
    description: 'Verifies return of borrowed books and settlement of library fines.',
    orderIndex: 1,
  },
  {
    code: 'FINANCE',
    name: 'Finance Office',
    description: 'Manages student tuition, fees, and other financial obligations.',
    orderIndex: 2,
  },
  {
    code: 'DORMITORY',
    name: 'Dormitory Office',
    description: 'Confirms room clearance, key return, and outstanding dormitory fees.',
    orderIndex: 3,
  },
  {
    code: 'STUDENT_AFFAIRS',
    name: 'Student Affairs',
    description: 'Oversees student welfare, clubs, and extracurricular activity obligations.',
    orderIndex: 4,
  },
  {
    code: 'REGISTRAR',
    name: 'Registrar Office',
    description: 'Handles academic records, transcripts, and student enrollment verification.',
    orderIndex: 5,
  },
  {
    code: 'LAPTOP_SECURITY',
    name: 'Laptop Security',
    description: 'Verifies laptop registration status and resolves any security holds.',
    orderIndex: 6,
  },
]

// ── Officer accounts (one per department) ───────────────────────────────────

const officers = [
  {
    name: 'Library Officer',
    username: 'officer.library',
    email: 'library.officer@aastu.edu',
    password: 'Officer@1234',
    role: 'LIBRARY_OFFICER',
    departmentCode: 'LIBRARY',
  },
  {
    name: 'Finance Officer',
    username: 'officer.finance',
    email: 'finance.officer@aastu.edu',
    password: 'Officer@1234',
    role: 'FINANCE_OFFICER',
    departmentCode: 'FINANCE',
  },
  {
    name: 'Dormitory Officer',
    username: 'officer.dormitory',
    email: 'dormitory.officer@aastu.edu',
    password: 'Officer@1234',
    role: 'DORM_OFFICER',
    departmentCode: 'DORMITORY',
  },
  {
    name: 'Student Affairs Officer',
    username: 'officer.studentaffairs',
    email: 'studentaffairs.officer@aastu.edu',
    password: 'Officer@1234',
    role: 'DEPARTMENT_OFFICER',
    departmentCode: 'STUDENT_AFFAIRS',
  },
  {
    name: 'Registrar Officer',
    username: 'officer.registrar',
    email: 'registrar.officer@aastu.edu',
    password: 'Officer@1234',
    role: 'REGISTRAR_OFFICER',
    departmentCode: 'REGISTRAR',
  },
  {
    name: 'Laptop Security Officer',
    username: 'officer.laptop',
    email: 'laptop.officer@aastu.edu',
    password: 'Officer@1234',
    role: 'LAPTOP_SECURITY_OFFICER',
    departmentCode: 'LAPTOP_SECURITY',
  },
]

// ── Helpers ──────────────────────────────────────────────────────────────────

async function upsertUser(account) {
  const existing = await pool.query(
    `SELECT id, username FROM "User" WHERE email = $1 OR username = $2`,
    [account.email, account.username]
  )
  if (existing.rows.length) {
    const row = existing.rows[0]
    // Backfill username if it was added after the user was first seeded
    if (!row.username && account.username) {
      await pool.query(`UPDATE "User" SET username = $1 WHERE id = $2`, [account.username, row.id])
      console.log(`🔧  Backfilled username for: ${account.username}`)
    } else {
      console.log(`⚠️  User already exists: ${account.username}`)
    }
    return row.id
  }
  const hashed = await bcrypt.hash(account.password, 10)
  const id = crypto.randomUUID()
  await pool.query(
    `INSERT INTO "User" (id, name, username, email, password, role, "isVerified", "studentId")
     VALUES ($1, $2, $3, $4, $5, $6::"Role", true, NULL)`,
    [id, account.name, account.username, account.email, hashed, account.role]
  )
  console.log(`✅  Created ${account.role}: ${account.username} / ${account.password}`)
  return id
}

async function upsertDepartment(dept) {
  const existing = await pool.query(
    `SELECT id FROM clearance_departments WHERE code = $1`,
    [dept.code]
  )
  if (existing.rows.length) {
    console.log(`⚠️  Department already exists: ${dept.code}`)
    return existing.rows[0].id
  }
  const id = crypto.randomUUID()
  await pool.query(
    `INSERT INTO clearance_departments (id, code, name, description, "orderIndex", "isActive", "createdAt")
     VALUES ($1, $2, $3, $4, $5, true, NOW())`,
    [id, dept.code, dept.name, dept.description, dept.orderIndex]
  )
  console.log(`✅  Created department [${dept.orderIndex}] ${dept.name}`)
  return id
}

async function assignOfficerToDepartment(userId, departmentId) {
  const existing = await pool.query(
    `SELECT id FROM department_assignments WHERE "departmentId" = $1 AND "userId" = $2`,
    [departmentId, userId]
  )
  if (existing.rows.length) {
    console.log(`⚠️  Assignment already exists for user ${userId} in dept ${departmentId}`)
    return
  }
  await pool.query(
    `INSERT INTO department_assignments (id, "departmentId", "userId", "isApprover", "assignedAt")
     VALUES ($1, $2, $3, true, NOW())`,
    [crypto.randomUUID(), departmentId, userId]
  )
  console.log(`   ↳  Assigned officer to department`)
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function seed() {
  console.log('\n── Base accounts ───────────────────────────────────────')
  for (const account of accounts) {
    await upsertUser(account)
  }

  console.log('\n── Clearance departments ───────────────────────────────')
  const deptIdByCode = {}
  for (const dept of departments) {
    deptIdByCode[dept.code] = await upsertDepartment(dept)
  }

  console.log('\n── Officer accounts & assignments ──────────────────────')
  for (const officer of officers) {
    const userId = await upsertUser(officer)
    const departmentId = deptIdByCode[officer.departmentCode]
    await assignOfficerToDepartment(userId, departmentId)
  }

  console.log('\n✔  Seed complete.\n')
  await pool.end()
}

seed().catch(err => {
  console.error('Seed failed:', err)
  process.exit(1)
})
