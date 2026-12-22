import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAdmin } from '../middleware/auth.js';
import { query } from '../config/db.js';
import { logActivity } from '../services/inboxService.js';
import { validateUuidParam } from '../utils/validation.js';

const router = express.Router();
router.use(requireAdmin);
router.param('id', validateUuidParam('priority user ID'));

router.get('/', asyncHandler(async (_req, res) => {
  const resq = await query(
    `SELECT pu.*, u.ig_sender_id, u.username, u.name, u.profile_pic_url
     FROM priority_users pu
     JOIN instagram_users u ON u.id = pu.instagram_user_id
     ORDER BY CASE pu.priority_level WHEN 'VIP' THEN 0 WHEN 'HIGH' THEN 1 ELSE 2 END, pu.updated_at DESC`
  );
  res.json({ priorityUsers: resq.rows });
}));

const upsertSchema = z.object({
  instagram_user_id: z.string().uuid().optional(),
  ig_sender_id: z.string().optional(),
  username: z.string().optional(),
  vip_status: z.boolean().optional(),
  priority_level: z.enum(['NORMAL', 'HIGH', 'VIP']).optional(),
  special_ai_instructions: z.string().max(5000).optional().nullable(),
  internal_notes: z.string().max(5000).optional().nullable(),
});

router.post('/', asyncHandler(async (req, res) => {
  const parsed = upsertSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid payload', details: parsed.error.flatten() });
  let instagramUserId = parsed.data.instagram_user_id;
  if (!instagramUserId && parsed.data.ig_sender_id) {
    const u = await query(`INSERT INTO instagram_users (ig_sender_id, username) VALUES ($1,$2)
      ON CONFLICT (ig_sender_id) DO UPDATE SET username=COALESCE(EXCLUDED.username, instagram_users.username), updated_at=NOW() RETURNING id`,
      [parsed.data.ig_sender_id, parsed.data.username || null]);
    instagramUserId = u.rows[0].id;
  }
  if (!instagramUserId) return res.status(400).json({ error: 'instagram_user_id or ig_sender_id is required' });

  const priorityLevel = parsed.data.priority_level || (parsed.data.vip_status ? 'VIP' : 'NORMAL');
  const vip = parsed.data.vip_status ?? priorityLevel === 'VIP';
  const r = await query(
    `INSERT INTO priority_users (instagram_user_id, vip_status, priority_level, special_ai_instructions, internal_notes, created_by_admin_id)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (instagram_user_id) DO UPDATE SET
       vip_status=EXCLUDED.vip_status,
       priority_level=EXCLUDED.priority_level,
       special_ai_instructions=EXCLUDED.special_ai_instructions,
       internal_notes=EXCLUDED.internal_notes,
       updated_at=NOW()
     RETURNING *`,
    [instagramUserId, vip, priorityLevel, parsed.data.special_ai_instructions ?? null, parsed.data.internal_notes ?? null, req.admin.id]
  );
  await query(`UPDATE conversations SET is_priority=$2, priority_level=$3, updated_at=NOW() WHERE instagram_user_id=$1`, [instagramUserId, vip || priorityLevel !== 'NORMAL', priorityLevel]);
  await logActivity('admin', req.admin.id, 'priority_user_upserted', 'priority_user', r.rows[0].id, { instagramUserId, priorityLevel, vip });
  res.json({ priorityUser: r.rows[0] });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const existing = (await query('SELECT * FROM priority_users WHERE id=$1', [req.params.id])).rows[0];
  if (!existing) return res.status(404).json({ error: 'Not found' });
  await query('DELETE FROM priority_users WHERE id=$1', [req.params.id]);
  await query(`UPDATE conversations SET is_priority=FALSE, priority_level='NORMAL', updated_at=NOW() WHERE instagram_user_id=$1`, [existing.instagram_user_id]);
  await logActivity('admin', req.admin.id, 'priority_user_deleted', 'priority_user', req.params.id, {});
  res.json({ ok: true });
}));

export default router;
