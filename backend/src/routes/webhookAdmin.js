import express from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAdmin } from '../middleware/auth.js';
import { query } from '../config/db.js';

const router = express.Router();
router.use(requireAdmin);

router.get('/events', asyncHandler(async (req, res) => {
  const limit = Math.min(200, Number(req.query.limit) || 100);
  const rows = (await query(`SELECT id, source, external_event_key, signature_valid, event_type, processing_status, error_message, received_at, processed_at
    FROM webhook_events ORDER BY received_at DESC LIMIT $1`, [limit])).rows;
  res.json({ events: rows });
}));

router.get('/events/:id', asyncHandler(async (req, res) => {
  const row = (await query('SELECT * FROM webhook_events WHERE id=$1', [req.params.id])).rows[0];
  if (!row) return res.status(404).json({ error: 'Not found' });
  res.json({ event: row });
}));

export default router;
