import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { Pool } from 'pg';

dotenv.config();

const email = (process.env.ADMIN_EMAIL || 'admin@local.test').toLowerCase();
const password = process.env.ADMIN_PASSWORD || 'Admin@123456';
const name = process.env.ADMIN_NAME || 'Administrator';

if (String(password).length < 6) {
  console.error('ADMIN_PASSWORD must be at least 6 characters.');
  process.exit(1);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

try {
  const hash = await bcrypt.hash(password, 12);
  const existing = await pool.query('SELECT id FROM admins WHERE email=$1', [email]);

  if (existing.rows[0]) {
    await pool.query(
      `UPDATE admins
       SET password_hash=$1, name=$2, role='admin', is_active=TRUE, updated_at=NOW()
       WHERE email=$3`,
      [hash, name, email]
    );
    console.log(`Updated admin password for ${email}`);
  } else {
    await pool.query(
      `INSERT INTO admins (email, password_hash, name, role, is_active)
       VALUES ($1, $2, $3, 'admin', TRUE)`,
      [email, hash, name]
    );
    console.log(`Created admin ${email}`);
  }
} finally {
  await pool.end();
}
