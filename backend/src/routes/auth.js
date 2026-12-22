import express from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { authenticateAdmin, changeAdminPassword, signAdminToken } from '../services/authService.js';
import { requireAdmin } from '../middleware/auth.js';
import { env } from '../config/env.js';
import { randomToken } from '../utils/crypto.js';
import { logActivity } from '../services/inboxService.js';

const router = express.Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: env.nodeEnv === 'production' ? 20 : 200, message: { error: 'Too many login attempts, try again later.' } });

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(200),
});

function setAuthCookies(res, token) {
  const secure = env.cookieSecure || env.nodeEnv === 'production';
  res.cookie(env.adminCookieName, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
  // CSRF token cookie (readable by frontend JS)
  res.cookie(env.csrfCookieName, randomToken(24), {
    httpOnly: false,
    secure,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid email or password format' });
  const admin = await authenticateAdmin(parsed.data.email, parsed.data.password);
  if (!admin) return res.status(401).json({ error: 'Invalid credentials' });
  const token = signAdminToken(admin);
  setAuthCookies(res, token);
  await logActivity('admin', admin.id, 'admin_login', 'admin', admin.id, { email: admin.email });
  res.json({ admin });
}));

router.post('/logout', (req, res) => {
  res.clearCookie(env.adminCookieName, { path: '/' });
  res.clearCookie(env.csrfCookieName, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAdmin, asyncHandler(async (req, res) => {
  // Refresh CSRF cookie if missing
  if (!req.cookies?.[env.csrfCookieName]) {
    const secure = env.cookieSecure || env.nodeEnv === 'production';
    res.cookie(env.csrfCookieName, randomToken(24), { httpOnly: false, secure, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000, path: '/' });
  }
  res.json({ admin: req.admin });
}));

router.post('/change-password', requireAdmin, asyncHandler(async (req, res) => {
  const schema = z.object({
    currentPassword: z.string().min(6).max(200),
    newPassword: z.string().min(8).max(200),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  await changeAdminPassword(req.admin.id, parsed.data.currentPassword, parsed.data.newPassword);
  await logActivity('admin', req.admin.id, 'admin_password_changed', 'admin', req.admin.id, {});
  res.json({ ok: true });
}));

export default router;

