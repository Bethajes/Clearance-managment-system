import pool from './src/lib/db.js';

async function checkData() {
  try {
    const studentCount = await pool.query('SELECT COUNT(*) FROM "Student"');
    const laptopCount = await pool.query('SELECT COUNT(*) FROM "Laptop"');
    const userStudentCount = await pool.query('SELECT COUNT(*) FROM "User" WHERE role = \'STUDENT\'');
    
    console.log('--- Database Summary ---');
    console.log(`Total Students (in Student table): ${studentCount.rows[0].count}`);
    console.log(`Total Laptops: ${laptopCount.rows[0].count}`);
    console.log(`Total Users with STUDENT role: ${userStudentCount.rows[0].count}`);
    
    if (parseInt(studentCount.rows[0].count) > 0) {
        console.log('\nSample Students:');
        const samples = await pool.query('SELECT id, name, username FROM "Student" LIMIT 5');
        console.table(samples.rows);
    }
    
    if (parseInt(laptopCount.rows[0].count) > 0) {
        console.log('\nSample Laptops:');
        const samples = await pool.query('SELECT id, "serialNumber", brand FROM "Laptop" LIMIT 5');
        console.table(samples.rows);
    }

    process.exit(0);
  } catch (err) {
    console.error('Error checking data:', err);
    process.exit(1);
  }
}

checkData();
