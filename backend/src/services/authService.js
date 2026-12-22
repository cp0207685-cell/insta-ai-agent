import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { env } from '../config/env.js';

export async function ensureDefaultAdmin() {
  const email = process.env.ADMIN_EMAIL || 'admin@local.test';
  const password = process.env.ADMIN_PASSWORD || 'Admin@123456';
  const name = process.env.ADMIN_NAME || 'Administrator';
  const existing = await query('SELECT id FROM admins LIMIT 1');
  if (existing.rows.length > 0) return { created: false, email };
  const hash = await bcrypt.hash(password, 12);
  await query(
    `INSERT INTO admins (email, password_hash, name, role) VALUES ($1, $2, $3, 'admin')`,
    [email.toLowerCase(), hash, name]
  );
  return { created: true, email, password };
}

export async function authenticateAdmin(email, password) {
  const res = await query('SELECT * FROM admins WHERE email=$1 AND is_active=TRUE', [String(email).toLowerCase()]);
  const admin = res.rows[0];
  if (!admin) return null;
  const ok = await bcrypt.compare(String(password), admin.password_hash);
  if (!ok) return null;
  await query('UPDATE admins SET last_login_at=NOW(), updated_at=NOW() WHERE id=$1', [admin.id]);
  return sanitizeAdmin(admin);
}

export function signAdminToken(admin) {
  return jwt.sign({ sub: admin.id, email: admin.email, role: admin.role, type: 'admin' }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

export function verifyAdminToken(token) {
  return jwt.verify(token, env.jwtSecret);
}

export function sanitizeAdmin(admin) {
  if (!admin) return null;
  const { password_hash, ...rest } = admin;
  return rest;
}

export async function getAdminById(id) {
  const res = await query('SELECT * FROM admins WHERE id=$1 AND is_active=TRUE', [id]);
  return sanitizeAdmin(res.rows[0]);
}

export async function changeAdminPassword(adminId, currentPassword, newPassword) {
  const res = await query('SELECT * FROM admins WHERE id=$1 AND is_active=TRUE', [adminId]);
  const admin = res.rows[0];
  if (!admin) throw Object.assign(new Error('Account not found'), { status: 404 });
  const ok = await bcrypt.compare(String(currentPassword), admin.password_hash);
  if (!ok) throw Object.assign(new Error('Current password is incorrect'), { status: 400 });
  const hash = await bcrypt.hash(String(newPassword), 12);
  await query('UPDATE admins SET password_hash=$2, updated_at=NOW() WHERE id=$1', [adminId, hash]);
  return true;
}
