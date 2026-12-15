import express from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAdmin } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = express.Router();
router.use(requireAdmin);

router.get('/', asyncHandler(async (req, res) => {
  const search = req.query.search ? `%${req.query.search}%` : null;
  const rows = (await query(
    `SELECT u.*, pu.vip_status, pu.priority_level, pu.special_ai_instructions, pu.internal_notes
     FROM instagram_users u
     LEFT JOIN priority_users pu ON pu.instagram_user_id = u.id
     WHERE ($1::text IS NULL OR u.username ILIKE $1 OR u.name ILIKE $1 OR u.ig_sender_id ILIKE $1)
     ORDER BY u.updated_at DESC LIMIT 200`,
    [search]
  )).rows;
  res.json({ users: rows });
}));

export default router;
