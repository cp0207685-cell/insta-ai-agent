import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAdmin } from '../middleware/auth.js';
import {
  PROVIDER_CATALOG,
  createProvider,
  deleteProvider,
  getEnvFallbackSummary,
  listProviders,
  reorderProviders,
  resetProviderStatus,
  testProviderById,
  updateProvider,
} from '../services/aiProviderService.js';
import { runPlaygroundPrompt } from '../services/aiService.js';
import { logActivity } from '../services/inboxService.js';
import { validateUuidParam } from '../utils/validation.js';
import { emit } from '../services/realtime.js';

const router = express.Router();
router.use(requireAdmin);
router.param('id', validateUuidParam('provider ID'));

router.get('/catalog', (_req, res) => {
  res.json({ catalog: PROVIDER_CATALOG });
});

router.get('/', asyncHandler(async (_req, res) => {
  const providers = await listProviders();
  res.json({
    providers,
    envFallback: getEnvFallbackSummary(),
  });
}));

const createSchema = z.object({
  provider: z.string().min(1).max(60),
  label: z.string().min(1).max(120).optional(),
  apiKey: z.string().min(3).max(500),
  model: z.string().max(160).optional().nullable(),
  baseUrl: z.string().max(500).optional().nullable(),
  priority: z.number().int().min(1).max(100000).optional(),
  isEnabled: z.boolean().optional(),
  autoTest: z.boolean().optional(),
});

router.post('/', asyncHandler(async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid provider key payload', details: parsed.error.flatten() });
  }
  const created = await createProvider({
    ...parsed.data,
    adminId: req.admin.id,
  });
  await logActivity('admin', req.admin.id, 'ai_provider_created', 'ai_provider', created.id, {
    provider: created.provider,
    label: created.label,
    model: created.model,
    keyPreview: created.key_preview,
  });

  let testResult = null;
  let finalProvider = created;
  if (parsed.data.autoTest) {
    testResult = await testProviderById(created.id);
    if (testResult.provider) finalProvider = testResult.provider;
  }

  emit('ai:providers_updated', {});
  res.status(201).json({ provider: finalProvider, testResult });
}));

const updateSchema = z.object({
  provider: z.string().min(1).max(60).optional(),
  label: z.string().min(1).max(120).optional(),
  apiKey: z.string().min(3).max(500).optional(),
  model: z.string().max(160).optional().nullable(),
  base_url: z.string().max(500).optional().nullable(),
  priority: z.number().int().min(1).max(100000).optional(),
  is_enabled: z.boolean().optional(),
});

router.put('/:id', asyncHandler(async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
  }
  const updated = await updateProvider(req.params.id, parsed.data);
  await logActivity('admin', req.admin.id, 'ai_provider_updated', 'ai_provider', updated.id, {
    provider: updated.provider,
    label: updated.label,
    isEnabled: updated.is_enabled,
    priority: updated.priority,
    keyUpdated: Boolean(parsed.data.apiKey),
  });
  emit('ai:providers_updated', {});
  res.json({ provider: updated });
}));

router.post('/:id/test', asyncHandler(async (req, res) => {
  const result = await testProviderById(req.params.id);
  await logActivity('admin', req.admin.id, 'ai_provider_tested', 'ai_provider', req.params.id, {
    ok: result.ok,
    model: result.model,
    latencyMs: result.latencyMs,
    error: result.error || null,
  }, result.ok ? 'info' : 'warn');
  emit('ai:providers_updated', {});
  res.json(result);
}));

router.post('/:id/reset', asyncHandler(async (req, res) => {
  const updated = await resetProviderStatus(req.params.id);
  await logActivity('admin', req.admin.id, 'ai_provider_reset', 'ai_provider', req.params.id, { label: updated.label });
  emit('ai:providers_updated', {});
  res.json({ provider: updated });
}));

router.post('/reorder', asyncHandler(async (req, res) => {
  const schema = z.object({ ids: z.array(z.string().uuid()).min(1).max(100) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid ids array' });
  const providers = await reorderProviders(parsed.data.ids);
  emit('ai:providers_updated', {});
  res.json({ providers });
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  const removed = await deleteProvider(req.params.id);
  await logActivity('admin', req.admin.id, 'ai_provider_deleted', 'ai_provider', removed.id, {
    provider: removed.provider,
    label: removed.label,
  });
  emit('ai:providers_updated', {});
  res.json({ ok: true });
}));

router.post('/playground', asyncHandler(async (req, res) => {
  const schema = z.object({
    prompt: z.string().min(1).max(2000),
    systemPrompt: z.string().max(4000).optional().nullable(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Prompt is required' });
  const out = await runPlaygroundPrompt(parsed.data);
  emit('ai:providers_updated', {});
  res.json({ ok: true, ...out });
}));

export default router;
