import OpenAI from 'openai';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { decryptText, encryptText } from '../utils/crypto.js';
import { logger } from '../utils/logger.js';

export const PROVIDER_CATALOG = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    protocol: 'gemini',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-3.5-flash-lite',
    suggestedModels: ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-pro'],
    requiresBaseUrl: false,
    keyPlaceholder: 'AIzaSy...',
  },
  {
    id: 'vertex_express',
    name: 'Google Vertex Express',
    protocol: 'gemini',
    defaultBaseUrl: 'https://aiplatform.googleapis.com/v1/publishers/google',
    defaultModel: 'gemini-2.5-flash',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3.5-flash-lite'],
    requiresBaseUrl: false,
    keyPlaceholder: 'AQ....',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
    requiresBaseUrl: false,
    keyPlaceholder: 'sk-proj-...',
  },
  {
    id: 'groq',
    name: 'Groq',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    suggestedModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'gemma2-9b-it'],
    requiresBaseUrl: false,
    keyPlaceholder: 'gsk_...',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-5-haiku-latest',
    suggestedModels: ['claude-3-5-haiku-latest', 'claude-3-5-sonnet-latest', 'claude-sonnet-4-20250514'],
    requiresBaseUrl: false,
    keyPlaceholder: 'sk-ant-...',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    protocol: 'openai',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.0-flash-exp:free',
    suggestedModels: [
      'google/gemini-2.0-flash-exp:free',
      'meta-llama/llama-3.3-70b-instruct:free',
      'openai/gpt-4o-mini',
      'deepseek/deepseek-chat',
    ],
    requiresBaseUrl: false,
    keyPlaceholder: 'sk-or-v1-...',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    requiresBaseUrl: false,
    keyPlaceholder: 'sk-...',
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-small-latest',
    suggestedModels: ['mistral-small-latest', 'mistral-medium-latest', 'mistral-large-latest'],
    requiresBaseUrl: false,
    keyPlaceholder: '...',
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-mini',
    suggestedModels: ['grok-3-mini', 'grok-2-latest'],
    requiresBaseUrl: false,
    keyPlaceholder: 'xai-...',
  },
  {
    id: 'together',
    name: 'Together AI',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.together.xyz/v1',
    defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    suggestedModels: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'Qwen/Qwen2.5-72B-Instruct-Turbo'],
    requiresBaseUrl: false,
    keyPlaceholder: '...',
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.fireworks.ai/inference/v1',
    defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    suggestedModels: ['accounts/fireworks/models/llama-v3p3-70b-instruct'],
    requiresBaseUrl: false,
    keyPlaceholder: 'fw_...',
  },
  {
    id: 'cohere',
    name: 'Cohere',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.cohere.ai/compatibility/v1',
    defaultModel: 'command-r',
    suggestedModels: ['command-r', 'command-r-plus'],
    requiresBaseUrl: false,
    keyPlaceholder: '...',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.perplexity.ai',
    defaultModel: 'sonar',
    suggestedModels: ['sonar', 'sonar-pro'],
    requiresBaseUrl: false,
    keyPlaceholder: 'pplx-...',
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    protocol: 'openai',
    defaultBaseUrl: 'https://api.cerebras.ai/v1',
    defaultModel: 'llama-3.3-70b',
    suggestedModels: ['llama-3.3-70b', 'llama3.1-8b'],
    requiresBaseUrl: false,
    keyPlaceholder: 'csk-...',
  },
  {
    id: 'custom',
    name: 'Custom OpenAI-Compatible',
    protocol: 'openai',
    defaultBaseUrl: '',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: [],
    requiresBaseUrl: true,
    keyPlaceholder: 'Enter API key...',
  },
];

const CATALOG_MAP = new Map(PROVIDER_CATALOG.map((p) => [p.id, p]));

// In-memory runtime state for optional environment fallback key (never persisted in frontend)
const envFallbackState = {
  status: 'ready',
  cooldownUntil: null,
  lastError: null,
  lastUsedAt: null,
  successCount: 0,
  failureCount: 0,
};

export function getProviderMeta(providerId) {
  return CATALOG_MAP.get(String(providerId || '').toLowerCase()) || CATALOG_MAP.get('custom');
}

export function maskApiKey(rawKey) {
  const s = String(rawKey || '').trim();
  if (!s) return '••••';
  if (s.length <= 10) return `${s.slice(0, 2)}••••${s.slice(-2)}`;
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

function sanitizeProviderRow(row) {
  const meta = getProviderMeta(row.provider);
  const now = Date.now();
  const cooldownMs = row.cooldown_until ? new Date(row.cooldown_until).getTime() : 0;
  const inCooldown = row.status === 'cooldown' && cooldownMs > now;
  return {
    id: row.id,
    provider: row.provider,
    provider_name: meta.name,
    protocol: meta.protocol,
    label: row.label,
    key_preview: row.key_preview,
    model: row.model || meta.defaultModel,
    base_url: row.base_url || meta.defaultBaseUrl,
    priority: Number(row.priority ?? 100),
    is_enabled: Boolean(row.is_enabled),
    status: !row.is_enabled ? 'disabled' : (row.status === 'cooldown' && !inCooldown ? 'ready' : row.status),
    cooldown_until: inCooldown ? row.cooldown_until : null,
    last_error: row.last_error || null,
    last_used_at: row.last_used_at || null,
    success_count: Number(row.success_count || 0),
    failure_count: Number(row.failure_count || 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function detectEnvProvider() {
  const key = String(env.openai.apiKey || '').trim();
  if (!key) return null;
  const base = String(env.openai.baseURL || '').trim();
  let provider = 'openai';
  if (key.startsWith('AQ.') || base.includes('aiplatform.googleapis.com')) provider = 'vertex_express';
  else if (base.includes('generativelanguage.googleapis.com') || key.startsWith('AIza')) provider = 'gemini';
  else if (base.includes('groq.com') || key.startsWith('gsk_')) provider = 'groq';
  else if (base.includes('anthropic.com') || key.startsWith('sk-ant-')) provider = 'anthropic';
  else if (base.includes('openrouter.ai') || key.startsWith('sk-or-')) provider = 'openrouter';
  else if (base.includes('deepseek.com')) provider = 'deepseek';
  else if (base.includes('mistral.ai')) provider = 'mistral';
  else if (base.includes('x.ai')) provider = 'xai';
  else if (base.includes('together.xyz')) provider = 'together';
  else if (base.includes('fireworks.ai')) provider = 'fireworks';
  else if (base.includes('cerebras.ai')) provider = 'cerebras';
  else if (base) provider = 'custom';

  const meta = getProviderMeta(provider);
  const resolvedBase = provider === 'gemini'
    ? meta.defaultBaseUrl
    : (provider === 'vertex_express' ? meta.defaultBaseUrl : (base || meta.defaultBaseUrl));
  return {
    id: '__env_fallback__',
    source: 'env',
    provider,
    provider_name: `${meta.name} (ENV)`,
    protocol: meta.protocol,
    label: 'Environment Fallback Key',
    apiKey: key,
    key_preview: maskApiKey(key),
    model: env.openai.model || meta.defaultModel,
    base_url: resolvedBase,
    priority: 999999,
    is_enabled: true,
    ...envFallbackState,
  };
}

export function getEnvFallbackSummary() {
  const det = detectEnvProvider();
  if (!det) return { configured: false };
  const inCooldown = envFallbackState.status === 'cooldown' && envFallbackState.cooldownUntil && new Date(envFallbackState.cooldownUntil).getTime() > Date.now();
  return {
    configured: true,
    provider: det.provider,
    provider_name: det.provider_name,
    key_preview: det.key_preview,
    model: det.model,
    status: envFallbackState.status === 'cooldown' && !inCooldown ? 'ready' : envFallbackState.status,
    cooldown_until: inCooldown ? envFallbackState.cooldownUntil : null,
    last_error: envFallbackState.lastError,
    last_used_at: envFallbackState.lastUsedAt,
    success_count: envFallbackState.successCount,
    failure_count: envFallbackState.failureCount,
  };
}

export async function listProviders() {
  const res = await query(
    `SELECT * FROM ai_providers ORDER BY priority ASC, created_at ASC`
  );
  return res.rows.map(sanitizeProviderRow);
}

export async function createProvider({ provider, label, apiKey, model = null, baseUrl = null, priority = 100, isEnabled = true, adminId = null }) {
  const meta = getProviderMeta(provider);
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey) throw Object.assign(new Error('API key is required'), { status: 400 });
  if (meta.requiresBaseUrl && !String(baseUrl || '').trim()) {
    throw Object.assign(new Error('Base URL is required for custom provider'), { status: 400 });
  }
  const encrypted = encryptText(cleanKey);
  const preview = maskApiKey(cleanKey);
  const cleanModel = String(model || '').trim() || meta.defaultModel;
  const cleanBase = String(baseUrl || '').trim() || meta.defaultBaseUrl || null;
  const cleanLabel = String(label || '').trim() || `${meta.name} Key`;

  const res = await query(
    `INSERT INTO ai_providers (provider, label, api_key_encrypted, key_preview, model, base_url, priority, is_enabled, status, created_by_admin_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [meta.id, cleanLabel, encrypted, preview, cleanModel, cleanBase, Number(priority) || 100, Boolean(isEnabled), isEnabled ? 'ready' : 'disabled', adminId]
  );
  return sanitizeProviderRow(res.rows[0]);
}

export async function updateProvider(id, patch) {
  const existing = (await query('SELECT * FROM ai_providers WHERE id=$1', [id])).rows[0];
  if (!existing) throw Object.assign(new Error('AI provider entry not found'), { status: 404 });

  const providerId = patch.provider ?? existing.provider;
  const meta = getProviderMeta(providerId);
  const nextEncrypted = patch.apiKey && String(patch.apiKey).trim()
    ? encryptText(String(patch.apiKey).trim())
    : existing.api_key_encrypted;
  const nextPreview = patch.apiKey && String(patch.apiKey).trim()
    ? maskApiKey(String(patch.apiKey).trim())
    : existing.key_preview;
  const nextEnabled = patch.is_enabled ?? patch.isEnabled ?? existing.is_enabled;
  const nextBaseUrl = patch.base_url !== undefined ? (String(patch.base_url || '').trim() || meta.defaultBaseUrl || null) : existing.base_url;
  const nextModel = patch.model !== undefined ? (String(patch.model || '').trim() || meta.defaultModel) : existing.model;
  const nextLabel = patch.label !== undefined ? (String(patch.label || '').trim() || existing.label) : existing.label;
  const nextPriority = patch.priority !== undefined ? Number(patch.priority) : existing.priority;

  const shouldResetStatus = Boolean(patch.apiKey && String(patch.apiKey).trim()) || patch.model !== undefined || patch.base_url !== undefined || (nextEnabled && existing.status === 'disabled');
  const nextStatus = !nextEnabled ? 'disabled' : (shouldResetStatus ? 'ready' : existing.status);
  const nextCooldown = shouldResetStatus ? null : existing.cooldown_until;
  const nextError = shouldResetStatus ? null : existing.last_error;

  const res = await query(
    `UPDATE ai_providers
     SET provider=$2, label=$3, api_key_encrypted=$4, key_preview=$5, model=$6, base_url=$7,
         priority=$8, is_enabled=$9, status=$10, cooldown_until=$11, last_error=$12, updated_at=NOW()
     WHERE id=$1
     RETURNING *`,
    [id, meta.id, nextLabel, nextEncrypted, nextPreview, nextModel, nextBaseUrl, nextPriority, Boolean(nextEnabled), nextStatus, nextCooldown, nextError]
  );
  return sanitizeProviderRow(res.rows[0]);
}

export async function resetProviderStatus(id) {
  const res = await query(
    `UPDATE ai_providers
     SET status = CASE WHEN is_enabled THEN 'ready' ELSE 'disabled' END,
         cooldown_until = NULL,
         last_error = NULL,
         updated_at = NOW()
     WHERE id=$1
     RETURNING *`,
    [id]
  );
  if (!res.rows[0]) throw Object.assign(new Error('AI provider entry not found'), { status: 404 });
  return sanitizeProviderRow(res.rows[0]);
}

export async function deleteProvider(id) {
  const res = await query('DELETE FROM ai_providers WHERE id=$1 RETURNING id, provider, label', [id]);
  if (!res.rows[0]) throw Object.assign(new Error('AI provider entry not found'), { status: 404 });
  return res.rows[0];
}

export async function reorderProviders(ids) {
  for (let i = 0; i < ids.length; i += 1) {
    await query('UPDATE ai_providers SET priority=$2, updated_at=NOW() WHERE id=$1', [ids[i], (i + 1) * 10]);
  }
  return listProviders();
}

export async function getActiveProviderCandidates() {
  const res = await query(
    `SELECT * FROM ai_providers WHERE is_enabled=TRUE ORDER BY priority ASC, created_at ASC`
  );
  const now = Date.now();
  const ready = [];
  const coolingDown = [];

  for (const row of res.rows) {
    let apiKey = null;
    try {
      apiKey = decryptText(row.api_key_encrypted);
    } catch (err) {
      logger.warn('Failed to decrypt AI provider key', { id: row.id, error: err.message });
      continue;
    }
    if (!apiKey) continue;

    const meta = getProviderMeta(row.provider);
    const candidate = {
      id: row.id,
      source: 'db',
      provider: row.provider,
      provider_name: meta.name,
      protocol: meta.protocol,
      label: row.label,
      apiKey,
      key_preview: row.key_preview,
      model: row.model || meta.defaultModel,
      base_url: row.base_url || meta.defaultBaseUrl,
      priority: Number(row.priority ?? 100),
      status: row.status,
      cooldown_until: row.cooldown_until,
    };

    if (row.status === 'invalid') continue;
    const cooldownMs = row.cooldown_until ? new Date(row.cooldown_until).getTime() : 0;
    if (row.status === 'cooldown' && cooldownMs > now) {
      coolingDown.push({ candidate, cooldownMs });
    } else {
      ready.push(candidate);
    }
  }

  const envDet = detectEnvProvider();
  if (envDet) {
    const envCdMs = envFallbackState.cooldownUntil ? new Date(envFallbackState.cooldownUntil).getTime() : 0;
    if (envFallbackState.status === 'invalid') {
      // Skip invalid env key when DB keys exist; do not keep trying known-bad env key.
    } else if (envFallbackState.status === 'cooldown' && envCdMs > now) {
      coolingDown.push({ candidate: envDet, cooldownMs: envCdMs });
    } else {
      ready.push(envDet);
    }
  }

  if (ready.length > 0) return ready;
  // If every non-invalid key is currently cooling down, try the one closest to expiry as a fallback.
  coolingDown.sort((a, b) => a.cooldownMs - b.cooldownMs);
  return coolingDown.map((x) => x.candidate);
}

export function classifyProviderError(err) {
  const status = Number(err?.status || err?.statusCode || err?.response?.status || 0);
  const msg = String(err?.message || err || 'Unknown AI provider error');
  const lower = msg.toLowerCase();

  const isDailyOrBilling = /billing|insufficient.*(quota|credit|balance|funds)|credit balance|exceeded.*quota|current quota|per day|daily limit|payment required/.test(lower) || status === 402;
  const isRateLimit = status === 429 || status === 503 || status === 529 || /rate.?limit|resource_exhausted|too many requests|tokens? per min|requests? per min|overloaded|capacity/.test(lower);
  const isAuthError = (status === 401 || status === 403 || /invalid.*api.?key|api_key_invalid|incorrect api key|authentication_error|unauthorized|permission_denied|key.*expired|key.*revoked/.test(lower)) && !isRateLimit && !isDailyOrBilling;

  let cooldownSeconds = 30;
  if (isDailyOrBilling) cooldownSeconds = 900; // 15 min
  else if (isRateLimit) cooldownSeconds = 60; // 1 min

  const retryHeader = err?.headers?.get?.('retry-after') || err?.headers?.['retry-after'];
  const retryNum = Number.parseInt(String(retryHeader || ''), 10);
  if (Number.isFinite(retryNum) && retryNum > 0) {
    cooldownSeconds = Math.min(3600, Math.max(15, retryNum));
  }

  return {
    status,
    message: msg.slice(0, 800),
    isQuotaOrLimit: isRateLimit || isDailyOrBilling,
    isInvalidAuth: isAuthError,
    cooldownSeconds,
  };
}

export async function recordProviderSuccess(candidate, resolvedModel = null) {
  if (!candidate) return;
  if (candidate.source === 'env') {
    envFallbackState.status = 'active';
    envFallbackState.cooldownUntil = null;
    envFallbackState.lastError = null;
    envFallbackState.lastUsedAt = new Date().toISOString();
    envFallbackState.successCount += 1;
    return;
  }
  await query(
    `UPDATE ai_providers
     SET status='active',
         cooldown_until=NULL,
         last_error=NULL,
         last_used_at=NOW(),
         model = COALESCE($2, model),
         success_count = success_count + 1,
         updated_at=NOW()
     WHERE id=$1`,
    [candidate.id, resolvedModel && resolvedModel !== candidate.model ? resolvedModel : null]
  ).catch((e) => logger.warn('Failed recording provider success', { error: e.message }));
}

export async function recordProviderFailure(candidate, err) {
  const info = classifyProviderError(err);
  const nextStatus = info.isInvalidAuth ? 'invalid' : 'cooldown';
  const cooldownUntil = info.isInvalidAuth ? null : new Date(Date.now() + info.cooldownSeconds * 1000);

  if (candidate?.source === 'env') {
    envFallbackState.status = nextStatus;
    envFallbackState.cooldownUntil = cooldownUntil ? cooldownUntil.toISOString() : null;
    envFallbackState.lastError = info.message;
    envFallbackState.lastUsedAt = new Date().toISOString();
    envFallbackState.failureCount += 1;
    return info;
  }

  if (candidate?.id) {
    await query(
      `UPDATE ai_providers
       SET status=$2, cooldown_until=$3, last_error=$4, last_used_at=NOW(),
           failure_count = failure_count + 1, updated_at=NOW()
       WHERE id=$1`,
      [candidate.id, nextStatus, cooldownUntil, info.message]
    ).catch((e) => logger.warn('Failed recording provider failure', { error: e.message }));
  }
  return info;
}

function mergeConsecutiveMessages(messages) {
  const merged = [];
  for (const m of messages) {
    if (!m || m.role === 'system') continue;
    const role = m.role === 'assistant' ? 'assistant' : 'user';
    const text = String(m.content || '').trim();
    if (!text) continue;
    if (merged.length > 0 && merged[merged.length - 1].role === role) {
      merged[merged.length - 1].content += `\n\n${text}`;
    } else {
      merged.push({ role, content: text });
    }
  }
  return merged;
}

function normalizeGeminiBaseUrl({ apiKey, baseUrl, provider }) {
  const isVertex = provider === 'vertex_express' || String(apiKey || '').startsWith('AQ.') || String(baseUrl || '').includes('aiplatform.googleapis.com');
  if (isVertex) {
    return {
      isVertex: true,
      base: 'https://aiplatform.googleapis.com/v1/publishers/google',
    };
  }
  const raw = String(baseUrl || '').trim();
  if (!raw || raw.includes('generativelanguage.googleapis.com')) {
    return {
      isVertex: false,
      base: 'https://generativelanguage.googleapis.com/v1beta',
    };
  }
  return {
    isVertex: false,
    base: raw.replace(/\/openai(?:\/v1)?\/?$/, '').replace(/\/$/, ''),
  };
}

async function discoverGeminiModel(cleanBase, apiKey, excludeModel) {
  try {
    const res = await fetch(`${cleanBase}/models?key=${encodeURIComponent(apiKey)}`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({}));
    const models = (data?.models || [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((name) => name && name !== excludeModel && /gemini/i.test(name) && !/embedding|imagen|veo|tts|audio|live|aqa/i.test(name));
    if (!models.length) return null;
    const preferredOrder = [
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash',
      'gemini-2.5-flash-lite',
      'gemini-2.5-flash',
      'gemini-2.0-flash',
    ];
    for (const p of preferredOrder) {
      if (models.includes(p)) return p;
    }
    return models.find((m) => /flash-lite/i.test(m)) || models.find((m) => /flash/i.test(m)) || models[0];
  } catch {
    return null;
  }
}

async function sendGeminiRequest({ cleanBase, isVertex, apiKey, modelName, system, contents, temperature, maxTokens }) {
  const url = isVertex
    ? `${cleanBase}/models/${encodeURIComponent(modelName)}:generateContent`
    : `${cleanBase}/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const headers = {
    'Content-Type': 'application/json',
    ...(isVertex ? { 'x-goog-api-key': apiKey } : {}),
  };

  const body = {
    ...(system ? { systemInstruction: { parts: [{ text: String(system) }] } } : {}),
    contents,
    generationConfig: {
      temperature: Number(temperature ?? 0.7),
      maxOutputTokens: Number(maxTokens ?? 500),
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const rawText = await res.text().catch(() => '');
  let data = {};
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    const fallbackMsg = rawText ? rawText.replace(/\s+/g, ' ').slice(0, 180) : '';
    const msg = data?.error?.message || (fallbackMsg ? `Gemini API error (${res.status}): ${fallbackMsg}` : `Gemini API error (${res.status})`);
    const err = new Error(msg);
    err.status = res.status;
    err.headers = res.headers;
    err.meta = data?.error || data;
    throw err;
  }
  const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
  if (!text) throw new Error('Gemini returned an empty response');
  return { text, model: modelName, usage: data?.usageMetadata || null };
}

async function callGemini({ provider, apiKey, baseUrl, model, system, messages, temperature, maxTokens }) {
  let modelName = String(model || 'gemini-3.5-flash-lite').replace(/^models\//, '');
  const { isVertex, base: cleanBase } = normalizeGeminiBaseUrl({ apiKey, baseUrl, provider });

  const merged = mergeConsecutiveMessages(messages);
  if (merged.length === 0) {
    merged.push({ role: 'user', content: 'Hello' });
  }
  // Gemini 3+ models require the final turn to have role "user"
  if (merged[merged.length - 1].role !== 'user') {
    merged.push({ role: 'user', content: 'Please reply based on the conversation above.' });
  }
  const contents = merged.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  try {
    return await sendGeminiRequest({ cleanBase, isVertex, apiKey, modelName, system, contents, temperature, maxTokens });
  } catch (err) {
    const msg = String(err?.message || '');
    const isModelMissing = err?.status === 404 || /no longer available|not found|not supported for generateContent/i.test(msg);
    if (!isModelMissing) throw err;

    // Auto-heal retired or unknown Gemini model by parsing recommended replacement or querying ListModels
    const match = msg.match(/use\s+models\/([a-z0-9._-]+)/i);
    let replacement = match?.[1] || null;
    if ((!replacement || replacement === modelName) && !isVertex) {
      replacement = await discoverGeminiModel(cleanBase, apiKey, modelName);
    }
    if (!replacement && isVertex && modelName !== 'gemini-2.5-flash') {
      replacement = 'gemini-2.5-flash';
    }
    if (!replacement || replacement === modelName) throw err;

    logger.warn('Auto-healing deprecated/missing Gemini model', { from: modelName, to: replacement });
    const out = await sendGeminiRequest({
      cleanBase,
      isVertex,
      apiKey,
      modelName: replacement,
      system,
      contents,
      temperature,
      maxTokens,
    });
    return { ...out, model: replacement, autoHealedFrom: modelName };
  }
}

async function callAnthropic({ apiKey, baseUrl, model, system, messages, temperature, maxTokens }) {
  const cleanBase = String(baseUrl || 'https://api.anthropic.com/v1').replace(/\/$/, '');
  const merged = mergeConsecutiveMessages(messages);
  if (merged.length === 0 || merged[0].role !== 'user') {
    merged.unshift({ role: 'user', content: 'Continue.' });
  }
  const res = await fetch(`${cleanBase}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: model || 'claude-3-5-haiku-latest',
      max_tokens: Number(maxTokens ?? 500),
      temperature: Number(temperature ?? 0.7),
      ...(system ? { system: String(system) } : {}),
      messages: merged,
    }),
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Anthropic API error (${res.status})`);
    err.status = res.status;
    err.headers = res.headers;
    err.meta = data?.error || data;
    throw err;
  }
  const text = (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text || '').join('').trim();
  if (!text) throw new Error('Anthropic returned an empty response');
  return { text, model: data?.model || model, usage: data?.usage || null };
}

async function callOpenAICompatible({ provider, apiKey, baseUrl, model, system, messages, temperature, maxTokens }) {
  const meta = getProviderMeta(provider);
  const resolvedBase = String(baseUrl || meta.defaultBaseUrl || '').trim();
  const opts = {
    apiKey,
    timeout: 30000,
    maxRetries: 0,
    ...(resolvedBase ? { baseURL: resolvedBase } : {}),
    ...(provider === 'openrouter' ? {
      defaultHeaders: {
        'HTTP-Referer': env.appBaseUrl,
        'X-Title': 'AIVA Instagram AI Agent',
      },
    } : {}),
  };
  const client = new OpenAI(opts);
  const finalMessages = [
    ...(system ? [{ role: 'system', content: String(system) }] : []),
    ...messages.filter((m) => m.role !== 'system' && String(m.content || '').trim()),
  ];
  const reqPayload = {
    model: model || meta.defaultModel,
    temperature: Number(temperature ?? 0.7),
    max_tokens: Number(maxTokens ?? 500),
    messages: finalMessages,
  };

  let completion;
  try {
    completion = await client.chat.completions.create(reqPayload);
  } catch (err) {
    // Handle reasoning/newer models that expect max_completion_tokens instead of max_tokens
    if (/max_completion_tokens/i.test(String(err?.message || ''))) {
      const retryPayload = { ...reqPayload, max_completion_tokens: reqPayload.max_tokens };
      delete retryPayload.max_tokens;
      completion = await client.chat.completions.create(retryPayload);
    } else {
      throw err;
    }
  }
  const text = completion.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error(`${meta.name} returned an empty response`);
  return { text, model: completion.model || reqPayload.model, usage: completion.usage || null };
}

export async function invokeProviderCompletion(candidate, { system, messages, temperature = 0.7, maxTokens = 500, modelOverride = null }) {
  const model = modelOverride || candidate.model || getProviderMeta(candidate.provider).defaultModel;
  const protocol = candidate.protocol || getProviderMeta(candidate.provider).protocol;

  if (protocol === 'gemini') {
    return callGemini({ provider: candidate.provider, apiKey: candidate.apiKey, baseUrl: candidate.base_url, model, system, messages, temperature, maxTokens });
  }
  if (protocol === 'anthropic') {
    return callAnthropic({ apiKey: candidate.apiKey, baseUrl: candidate.base_url, model, system, messages, temperature, maxTokens });
  }
  return callOpenAICompatible({
    provider: candidate.provider,
    apiKey: candidate.apiKey,
    baseUrl: candidate.base_url,
    model,
    system,
    messages,
    temperature,
    maxTokens,
  });
}

export async function testProviderById(id) {
  const row = (await query('SELECT * FROM ai_providers WHERE id=$1', [id])).rows[0];
  if (!row) throw Object.assign(new Error('AI provider entry not found'), { status: 404 });

  const meta = getProviderMeta(row.provider);
  const apiKey = decryptText(row.api_key_encrypted);
  const candidate = {
    id: row.id,
    source: 'db',
    provider: row.provider,
    provider_name: meta.name,
    protocol: meta.protocol,
    label: row.label,
    apiKey,
    model: row.model || meta.defaultModel,
    base_url: row.base_url || meta.defaultBaseUrl,
  };

  const startedAt = Date.now();
  try {
    const out = await invokeProviderCompletion(candidate, {
      system: 'You are a connectivity test assistant.',
      messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      temperature: 0,
      maxTokens: 20,
    });
    await recordProviderSuccess(candidate, out.model);
    const updated = sanitizeProviderRow((await query('SELECT * FROM ai_providers WHERE id=$1', [id])).rows[0]);
    return { ok: true, reply: out.text, model: out.model, latencyMs: Date.now() - startedAt, provider: updated };
  } catch (err) {
    const info = await recordProviderFailure(candidate, err);
    const updated = sanitizeProviderRow((await query('SELECT * FROM ai_providers WHERE id=$1', [id])).rows[0]);
    return { ok: false, error: info.message, status: info.status, latencyMs: Date.now() - startedAt, provider: updated };
  }
}
