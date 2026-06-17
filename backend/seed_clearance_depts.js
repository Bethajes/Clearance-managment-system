import pool from './src/lib/db.js';
import crypto from 'crypto';

const departments = [
  { code: 'LIBRARY', name: 'Library', description: 'Library Office Clearance', orderIndex: 1 },
  { code: 'FINANCE', name: 'Finance', description: 'Finance Office Clearance', orderIndex: 2 },
  { code: 'DORMITORY', name: 'Dormitory', description: 'Dormitory Office Clearance', orderIndex: 3 },
  { code: 'STUDENT_AFFAIRS', name: 'Student Affairs', description: 'Student Affairs Office Clearance', orderIndex: 4 },
  { code: 'REGISTRAR', name: 'Registrar', description: 'Registrar Office Clearance', orderIndex: 5 },
  { code: 'LAPTOP_SECURITY', name: 'Laptop Security', description: 'Laptop Security Office Clearance', orderIndex: 6 }
];

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Deactivate existing departments that are not in our list
    await client.query(`UPDATE clearance_departments SET "isActive" = false WHERE code NOT IN (${departments.map((_, i) => '$' + (i + 1)).join(', ')})`, departments.map(d => d.code));
    
    for (const dept of departments) {
      const res = await client.query('SELECT id FROM clearance_departments WHERE code = $1', [dept.code]);
      if (res.rows.length > 0) {
        // Update existing
        await client.query(
          `UPDATE clearance_departments 
           SET name = $1, description = $2, "orderIndex" = $3, "isActive" = true 
           WHERE code = $4`,
          [dept.name, dept.description, dept.orderIndex, dept.code]
        );
        console.log(`Updated department: ${dept.code}`);
      } else {
        // Insert new
        const id = crypto.randomUUID();
        await client.query(
          `INSERT INTO clearance_departments (id, code, name, description, "orderIndex", "isActive") 
           VALUES ($1, $2, $3, $4, $5, true)`,
          [id, dept.code, dept.name, dept.description, dept.orderIndex]
        );
        console.log(`Created department: ${dept.code}`);
      }
    }
    
    await client.query('COMMIT');
    console.log('Departments seeded successfully');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Error seeding departments:', err);
  } finally {
    client.release();
    process.exit();
  }
}

seed();
