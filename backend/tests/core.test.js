import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { encryptText, decryptText, verifyMetaSignature } from '../src/utils/crypto.js';
import { isValidUuid } from '../src/utils/validation.js';
import { parseWebhookPayload, isWithinMessagingWindow } from '../src/services/metaService.js';
import {
  PROVIDER_CATALOG,
  classifyProviderError,
  getProviderMeta,
  invokeProviderCompletion,
  maskApiKey,
} from '../src/services/aiProviderService.js';
import { runAICompletionWithFailover } from '../src/services/aiService.js';

test('AES-256-GCM encryption and key masking keep secrets protected', () => {
  const secret = 'AIzaSyDemoSecretKey1234567890';
  const encrypted = encryptText(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptText(encrypted), secret);
  assert.equal(maskApiKey(secret), 'AIza••••7890');
  assert.equal(maskApiKey('shortkey'), 'sh••••ey');
});

test('Meta webhook signature verification & payload parsing', () => {
  const body = JSON.stringify({
    object: 'instagram',
    entry: [{
      id: '17841400000000',
      messaging: [{
        sender: { id: '999888777' },
        recipient: { id: '17841400000000' },
        timestamp: 1735000000000,
        message: { mid: 'mid.123', text: 'Hello price?' },
      }],
    }],
  });
  const secret = 'meta-app-secret-test';
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
  assert.equal(verifyMetaSignature(Buffer.from(body), sig, secret), true);
  assert.equal(verifyMetaSignature(Buffer.from(body), 'sha256=bad', secret), false);

  const parsed = parseWebhookPayload(JSON.parse(body));
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].type, 'message');
  assert.equal(parsed[0].senderId, '999888777');
  assert.equal(parsed[0].text, 'Hello price?');

  assert.equal(isWithinMessagingWindow(new Date(Date.now() - 60 * 60 * 1000)), true);
  assert.equal(isWithinMessagingWindow(new Date(Date.now() - 25 * 60 * 60 * 1000)), false);
});

test('UUID validation rejects invalid IDs and accepts v4 UUIDs', () => {
  assert.equal(isValidUuid('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isValidUuid('not-a-uuid'), false);
  assert.equal(isValidUuid('12345'), false);
});

test('Provider catalog and error classifier detect rate limit vs billing vs invalid auth', () => {
  assert.ok(PROVIDER_CATALOG.length >= 12);
  assert.equal(getProviderMeta('groq').protocol, 'openai');
  assert.equal(getProviderMeta('gemini').protocol, 'gemini');
  assert.equal(getProviderMeta('anthropic').protocol, 'anthropic');

  const rateErr = classifyProviderError(Object.assign(new Error('429 Too Many Requests'), { status: 429 }));
  assert.equal(rateErr.isQuotaOrLimit, true);
  assert.equal(rateErr.cooldownSeconds, 60);

  const quotaErr = classifyProviderError(Object.assign(new Error('You exceeded your current quota, check billing'), { status: 429 }));
  assert.equal(quotaErr.isQuotaOrLimit, true);
  assert.equal(quotaErr.cooldownSeconds, 900);

  const authErr = classifyProviderError(Object.assign(new Error('API_KEY_INVALID'), { status: 400 }));
  assert.equal(authErr.isInvalidAuth, true);
});

test('invokeProviderCompletion works across Gemini, Anthropic, and OpenAI-compatible protocols', async () => {
  const requests = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      requests.push({ url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : {} });
      res.setHeader('Content-Type', 'application/json');
      if (req.url.includes(':generateContent')) {
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Gemini OK' }] } }] }));
      } else if (req.url.endsWith('/messages')) {
        res.end(JSON.stringify({ model: 'claude-3-5-haiku-latest', content: [{ type: 'text', text: 'Claude OK' }] }));
      } else if (req.url.endsWith('/chat/completions')) {
        res.end(JSON.stringify({ model: 'llama-3.3-70b-versatile', choices: [{ message: { content: 'Groq OK' } }] }));
      } else {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: { message: 'Unknown path' } }));
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const g = await invokeProviderCompletion(
      { provider: 'gemini', protocol: 'gemini', apiKey: 'AIzaTest', base_url: `${base}/v1beta`, model: 'gemini-2.5-flash' },
      { system: 'Sys', messages: [{ role: 'user', content: 'Hi' }] }
    );
    assert.equal(g.text, 'Gemini OK');

    const a = await invokeProviderCompletion(
      { provider: 'anthropic', protocol: 'anthropic', apiKey: 'sk-ant-test', base_url: `${base}/v1`, model: 'claude-3-5-haiku-latest' },
      { system: 'Sys', messages: [{ role: 'user', content: 'Hi' }] }
    );
    assert.equal(a.text, 'Claude OK');

    const o = await invokeProviderCompletion(
      { provider: 'groq', protocol: 'openai', apiKey: 'gsk_test', base_url: `${base}/openai/v1`, model: 'llama-3.3-70b-versatile' },
      { system: 'Sys', messages: [{ role: 'user', content: 'Hi' }] }
    );
    assert.equal(o.text, 'Groq OK');
    assert.equal(requests.length, 3);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Gemini auto-heals deprecated 404 model and ensures final turn is user', async () => {
  const seen = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    seen.push({ url: String(url), headers: init.headers, lastRole: body.contents[body.contents.length - 1].role });
    if (String(url).includes('gemini-2.5-flash:generateContent')) {
      return new Response(JSON.stringify({
        error: {
          code: 404,
          message: 'This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite for the latest features.',
        },
      }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Healed 3.5 Reply' }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const out = await invokeProviderCompletion(
      {
        provider: 'gemini',
        protocol: 'gemini',
        apiKey: 'AIzaTestKey',
        base_url: 'https://generativelanguage.googleapis.com/v1beta/openai/v1',
        model: 'gemini-2.5-flash',
      },
      {
        system: 'Sys',
        messages: [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello' }],
      }
    );
    assert.equal(out.text, 'Healed 3.5 Reply');
    assert.equal(out.model, 'gemini-3.5-flash-lite');
    assert.equal(out.autoHealedFrom, 'gemini-2.5-flash');
    assert.equal(seen.length, 2);
    assert.equal(seen[0].lastRole, 'user');
    assert.ok(seen[0].url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'));
    assert.ok(seen[1].url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Gemini AQ. AI Studio key routes to generativelanguage.googleapis.com/v1beta and Vertex Express routes to aiplatform', async () => {
  const captured = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    captured.push({ url: String(url), headers: init.headers });
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Google OK' }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const g = await invokeProviderCompletion(
      {
        provider: 'gemini',
        protocol: 'gemini',
        apiKey: 'AQ.TestAIStudioKey',
        base_url: 'https://generativelanguage.googleapis.com/v1beta/openai/',
        model: 'gemini-3.5-flash-lite',
      },
      { system: 'Sys', messages: [{ role: 'user', content: 'Hi' }] }
    );
    assert.equal(g.text, 'Google OK');
    assert.ok(captured[0].url.startsWith('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'));

    const v = await invokeProviderCompletion(
      {
        provider: 'vertex_express',
        protocol: 'gemini',
        apiKey: 'AQ.TestVertexKey',
        base_url: 'https://aiplatform.googleapis.com/v1/publishers/google',
        model: 'gemini-2.5-flash',
      },
      { system: 'Sys', messages: [{ role: 'user', content: 'Hi' }] }
    );
    assert.equal(v.text, 'Google OK');
    assert.equal(captured[1].url, 'https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent');
    assert.equal(captured[1].headers['x-goog-api-key'], 'AQ.TestVertexKey');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('runAICompletionWithFailover automatically switches provider when primary hits rate limit', async () => {
  const events = [];
  const failures = [];
  const successes = [];
  const candidates = [
    { id: 'k1', provider: 'gemini', provider_name: 'Google Gemini', label: 'Gemini Primary', model: 'gemini-2.5-flash' },
    { id: 'k2', provider: 'groq', provider_name: 'Groq', label: 'Groq Backup', model: 'llama-3.3-70b-versatile' },
  ];

  const out = await runAICompletionWithFailover({
    system: 'Be helpful',
    messages: [{ role: 'user', content: 'Price please?' }],
    temperature: 0.7,
    maxTokens: 200,
    deps: {
      getCandidates: async () => candidates,
      invoke: async (candidate) => {
        if (candidate.id === 'k1') {
          const err = new Error('Resource exhausted: rate limit reached');
          err.status = 429;
          throw err;
        }
        return { text: 'Backup reply from Groq!', model: candidate.model, usage: null };
      },
      onFailure: async (c, err) => {
        failures.push(c.id);
        return classifyProviderError(err);
      },
      onSuccess: async (c) => { successes.push(c.id); },
      onEmit: (name, payload) => { events.push({ name, payload }); },
    },
  });

  assert.equal(out.text, 'Backup reply from Groq!');
  assert.equal(out.provider, 'groq');
  assert.equal(out.providerLabel, 'Groq Backup');
  assert.deepEqual(failures, ['k1']);
  assert.deepEqual(successes, ['k2']);
  assert.equal(out.attempts.length, 2);
  assert.equal(out.attempts[0].ok, false);
  assert.equal(out.attempts[1].ok, true);
  assert.ok(events.some((e) => e.name === 'ai:provider_switched' && e.payload.toLabel === 'Groq Backup'));
});
