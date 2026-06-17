import pool from './src/lib/db.js';
import bcrypt from 'bcryptjs';

async function checkAdmin() {
  try {
    const res = await pool.query('SELECT * FROM "User" WHERE username = $1', ['admin']);
    if (res.rows.length === 0) {
      console.log('Admin user NOT found in database.');
    } else {
      const user = res.rows[0];
      console.log('Admin user found:', {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role
      });
      const match = await bcrypt.compare('Admin@1234', user.password);
      console.log('Password "Admin@1234" matches:', match);
    }
    process.exit(0);
  } catch (err) {
    console.error('Error checking admin:', err);
    process.exit(1);
  }
}

checkAdmin();
