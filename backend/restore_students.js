import pool from './src/lib/db.js';

async function restoreStudents() {
  try {
    // 1. Get all users who are students
    const users = await pool.query('SELECT * FROM "User" WHERE role = \'STUDENT\'');
    console.log(`Migrating ${users.rows.length} students...`);

    for (const user of users.rows) {
      // If studentId is missing, generate one or use a placeholder
      const studentId = user.studentId || `ETS-GEN-${user.id.slice(0, 8)}`;
      const username = user.username || studentId.replace(/\//g, '');
      
      console.log(`Creating student record for ${user.name} (${studentId})`);

      // 2. Insert into Student table
      // We use ON CONFLICT DO NOTHING in case there are duplicates
      await pool.query(
        `INSERT INTO "Student" (id, name, email, department, "isActivated", username, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email`,
        [studentId, user.name, user.email, 'Unknown', true, username, user.password]
      );

      // 3. Link User back to Student
      await pool.query(
        'UPDATE "User" SET "studentId" = $1 WHERE id = $2',
        [studentId, user.id]
      );
    }

    console.log('Migration complete.');
    process.exit(0);
  } catch (err) {
    console.error('Error restoring students:', err);
    process.exit(1);
  }
}

restoreStudents();
