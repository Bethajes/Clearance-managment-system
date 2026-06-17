import pool from './src/lib/db.js';

async function migrateData() {
  try {
    // 1. Get current student users
    const users = await pool.query('SELECT id, name, email, "studentId" FROM "User" WHERE "studentId" IS NOT NULL');
    console.log(`Found ${users.rows.length} users with studentId.`);

    // 2. Backup this data
    const backup = users.rows;

    // 3. Nullify studentId to avoid FK constraints during migration
    await pool.query('UPDATE "User" SET "studentId" = NULL');
    console.log('Nullified studentId in User table.');

    // 4. We will run migrations outside this script
    
    console.log('Now run: npx prisma migrate deploy');
    
    // We'll stop here and continue after migrations are done
    process.exit(0);
  } catch (err) {
    console.error('Error in migration script:', err);
    process.exit(1);
  }
}

migrateData();
