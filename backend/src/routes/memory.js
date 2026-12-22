import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAdmin } from '../middleware/auth.js';
import { query } from '../config/db.js';
import { logActivity } from '../services/inboxService.js';
import { validateUuidParam } from '../utils/validation.js';

const router = express.Router();
router.use(requireAdmin);
router.param('instagramUserId', validateUuidParam('instagramUserId'));
router.param('id', validateUuidParam('memory ID'));

router.get('/user/:instagramUserId', asyncHandler(async (req, res) => {
  const rows = (await query(
    `SELECT * FROM user_memory WHERE instagram_user_id=$1 ORDER BY created_at DESC LIMIT 200`,
    [req.params.instagramUserId]
  )).rows;
  res.json({ memories: rows });
}));

router.post('/user/:instagramUserId', asyncHandler(async (req, res) => {
  const schema = z.object({ memory_type: z.enum(['short_term', 'long_term']), key: z.string().min(1).max(200), value: z.string().min(1).max(5000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid payload' });
  const r = await query(
    `INSERT INTO user_memory (instagram_user_id, memory_type, key, value, is_active) VALUES ($1,$2,$3,$4,TRUE) RETURNING *`,
    [req.params.instagramUserId, parsed.data.memory_type, parsed.data.key, parsed.data.value]
  );
  await logActivity('admin', req.admin.id, 'memory_created', 'user_memory', r.rows[0].id, { instagramUserId: req.params.instagramUserId });
  res.json({ memory: r.rows[0] });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  await query(`UPDATE user_memory SET is_active=FALSE, updated_at=NOW() WHERE id=$1`, [req.params.id]);
  await logActivity('admin', req.admin.id, 'memory_deleted', 'user_memory', req.params.id, {});
  res.json({ ok: true });
}));

export default router;
