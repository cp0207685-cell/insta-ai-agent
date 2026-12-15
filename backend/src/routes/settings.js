import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAdmin } from '../middleware/auth.js';
import { getAISettings, updateAISettings } from '../services/settingsService.js';
import { logActivity } from '../services/inboxService.js';
import { emit } from '../services/realtime.js';
import { query } from '../config/db.js';

const router = express.Router();
router.use(requireAdmin);

router.get('/ai', asyncHandler(async (_req, res) => {
  const settings = await getAISettings();
  res.json({ settings });
}));

const updateSchema = z.object({
  global_ai_enabled: z.boolean().optional(),
  emergency_stop: z.boolean().optional(),
  auto_resume_minutes: z.number().int().min(15).max(20).optional(),
  ai_generation_mode_default: z.enum(['AI_GENERATION', 'DIRECT']).optional(),
  typing_indicator_enabled: z.boolean().optional(),
  model: z.string().min(1).max(100).optional(),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().min(50).max(2000).optional(),
  personality: z.any().optional(),
  system_prompt_template: z.string().max(10000).nullable().optional(),
});

router.put('/ai', asyncHandler(async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid settings', details: parsed.error.flatten() });
  const settings = await updateAISettings(parsed.data);
  await logActivity('admin', req.admin.id, 'ai_settings_updated', 'ai_settings', '1', parsed.data);
  emit('settings:updated', { settings });
  res.json({ settings });
}));

router.post('/ai/global', asyncHandler(async (req, res) => {
  const schema = z.object({ action: z.enum(['GLOBAL_AI_ON', 'GLOBAL_AI_OFF', 'EMERGENCY_STOP', 'RESUME_ALL', 'PAUSE_ALL']) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid action' });
  let patch = {};
  switch (parsed.data.action) {
    case 'GLOBAL_AI_ON': patch = { global_ai_enabled: true, emergency_stop: false }; break;
    case 'GLOBAL_AI_OFF': patch = { global_ai_enabled: false }; break;
    case 'EMERGENCY_STOP': patch = { emergency_stop: true, global_ai_enabled: false }; break;
    case 'RESUME_ALL':
      patch = { global_ai_enabled: true, emergency_stop: false };
      await query(`UPDATE conversations SET mode='AI_ACTIVE', manual_takeover_permanent=FALSE, updated_at=NOW() WHERE mode != 'DISABLED'`);
      await query(`UPDATE conversation_modes SET mode='AI_ACTIVE', next_resume_at=NULL, manual_takeover_permanent=FALSE, updated_at=NOW() WHERE mode != 'DISABLED'`);
      await query(`UPDATE scheduled_jobs SET status='cancelled', updated_at=NOW() WHERE job_type='auto_resume_conversation' AND status='pending'`);
      break;
    case 'PAUSE_ALL':
      patch = { global_ai_enabled: false };
      await query(`UPDATE conversations SET mode='PAUSED', updated_at=NOW() WHERE mode='AI_ACTIVE'`);
      await query(`UPDATE conversation_modes SET mode='PAUSED', next_resume_at=NULL, updated_at=NOW() WHERE mode='AI_ACTIVE'`);
      break;
  }
  const settings = await updateAISettings(patch);
  await logActivity('admin', req.admin.id, 'global_ai_control', 'ai_settings', '1', { action: parsed.data.action });
  emit('settings:updated', { settings });
  emit('dashboard:alert', { type: 'warning', message: `Global action executed: ${parsed.data.action}` });
  res.json({ settings });
}));

export default router;
