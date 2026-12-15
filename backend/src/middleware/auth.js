import { env } from '../config/env.js';
import { getAdminById, verifyAdminToken } from '../services/authService.js';

export async function requireAdmin(req, res, next) {
  try {
    const token = req.cookies?.[env.adminCookieName];
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    const payload = verifyAdminToken(token);
    if (!payload || payload.type !== 'admin') return res.status(401).json({ error: 'Invalid session' });
    const admin = await getAdminById(payload.sub);
    if (!admin) return res.status(401).json({ error: 'Account not found' });
    req.admin = admin;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}

export function requireCsrf(req, res, next) {
  const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
  if (safeMethods.has(req.method)) return next();

  // Exempt endpoints that use other verification (Meta signature) or need bootstrap before CSRF cookie exists.
  const fullPath = `${req.baseUrl || ''}${req.path || ''}`;
  const exemptPaths = new Set([
    '/api/auth/login',
    '/api/meta/webhook',
    '/api/meta/oauth/callback',
  ]);
  if (exemptPaths.has(req.path) || exemptPaths.has(fullPath) || req.originalUrl?.startsWith('/api/meta/webhook')) return next();

  const cookie = req.cookies?.[env.csrfCookieName];
  const header = req.get('x-csrf-token');
  if (!cookie || !header || cookie !== header) {
    return res.status(403).json({ error: 'Invalid CSRF token' });
  }
  next();
}
