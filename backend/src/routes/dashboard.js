import express from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAdmin } from '../middleware/auth.js';
import { query } from '../config/db.js';
import { listProviders, getEnvFallbackSummary } from '../services/aiProviderService.js';

const router = express.Router();
router.use(requireAdmin);

router.get('/overview', asyncHandler(async (_req, res) => {
  const [convos, msgs, pending, jobs, ai] = await Promise.all([
    query(`SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status='open')::int AS open,
      COUNT(*) FILTER (WHERE status='pending')::int AS pending,
      COUNT(*) FILTER (WHERE mode='MANUAL_MODE')::int AS manual,
      COUNT(*) FILTER (WHERE mode='AI_ACTIVE')::int AS ai_active,
      COUNT(*) FILTER (WHERE priority_level='VIP')::int AS vip
      FROM conversations`),
    query(`SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE direction='inbound')::int AS inbound,
      COUNT(*) FILTER (WHERE direction='outbound')::int AS outbound,
      COUNT(*) FILTER (WHERE status='failed')::int AS failed,
      COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '24 hours')::int AS last_24h
      FROM messages`),
    query(`SELECT COUNT(*)::int AS count FROM conversations WHERE status='pending'`),
    query(`SELECT
      COUNT(*) FILTER (WHERE status='pending')::int AS pending,
      COUNT(*) FILTER (WHERE status='processing')::int AS processing,
      COUNT(*) FILTER (WHERE status='failed')::int AS failed
      FROM scheduled_jobs`),
    query(`SELECT * FROM ai_settings WHERE id=1`),
  ]);

  const [recentActivity, providerList] = await Promise.all([
    query(`SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 20`),
    listProviders(),
  ]);
  const envFallback = getEnvFallbackSummary();
  const providerSummary = {
    total: providerList.length,
    enabled: providerList.filter((p) => p.is_enabled).length,
    healthy: providerList.filter((p) => p.is_enabled && (p.status === 'ready' || p.status === 'active')).length,
    cooldown: providerList.filter((p) => p.is_enabled && p.status === 'cooldown').length,
    invalid: providerList.filter((p) => p.is_enabled && p.status === 'invalid').length,
    envFallbackConfigured: envFallback.configured,
    activePrimary: providerList.find((p) => p.is_enabled && (p.status === 'ready' || p.status === 'active')) || null,
  };

  res.json({
    conversations: convos.rows[0],
    messages: msgs.rows[0],
    pendingRequests: pending.rows[0].count,
    jobs: jobs.rows[0],
    aiSettings: ai.rows[0],
    aiProviders: providerSummary,
    recentActivity: recentActivity.rows,
  });
}));

router.get('/activity-logs', asyncHandler(async (req, res) => {
  const limit = Math.min(200, Number(req.query.limit) || 100);
  const rows = (await query(`SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT $1`, [limit])).rows;
  res.json({ logs: rows });
}));

export default router;
