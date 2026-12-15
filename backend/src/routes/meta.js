import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';
import { verifyMetaSignature, encryptText } from '../utils/crypto.js';
import { storeWebhookEvent, enqueueWebhookProcessing, logActivity } from '../services/inboxService.js';
import { getOAuthUrl, exchangeCodeForToken, exchangeForLongLivedToken, getPages, getInstagramProfile } from '../services/metaService.js';
import { requireAdmin } from '../middleware/auth.js';
import { query } from '../config/db.js';
import { getActiveInstagramAccount } from '../services/conversationService.js';
import { randomToken } from '../utils/crypto.js';

const router = express.Router();

// GET /api/meta/webhook - Meta verification challenge
router.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === env.meta.verifyToken) {
    res.status(200).send(String(challenge));
    return;
  }
  res.status(403).send('Verification failed');
});

// POST /api/meta/webhook - receive events
router.post('/webhook', asyncHandler(async (req, res) => {
  const signature = req.get('x-hub-signature-256');
  const raw = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
  const signatureValid = verifyMetaSignature(raw, signature, env.meta.appSecret);

  // Always acknowledge quickly after basic validation; store event for processing.
  // If signature invalid, store but do not process.
  const payload = req.body || {};
  const externalEventKey = makeEventKey(payload, signature);
  const { event, duplicate } = await storeWebhookEvent({
    signatureValid,
    payload,
    headers: { 'x-hub-signature-256': signature, 'user-agent': req.get('user-agent') },
    eventType: payload?.object || 'unknown',
    externalEventKey,
  });

  if (!signatureValid) {
    await logActivity('meta', null, 'webhook_signature_invalid', 'webhook_event', event?.id, { signaturePresent: Boolean(signature) }, 'warn');
    // Return 200 to avoid noisy retries? Better 403 to signal misconfig; but Meta may retry. Use 403.
    return res.status(403).json({ error: 'Invalid signature' });
  }

  if (event && !duplicate) {
    await enqueueWebhookProcessing(event.id);
  }

  // Meta requires fast 200.
  res.status(200).json({ received: true, duplicate });
}));

function makeEventKey(payload, signature) {
  // Build a stable key from message mids/timestamps when possible.
  try {
    const ids = [];
    for (const entry of payload?.entry || []) {
      for (const m of entry?.messaging || []) {
        if (m?.message?.mid) ids.push(`mid:${m.message.mid}`);
        else if (m?.timestamp && m?.sender?.id) ids.push(`ts:${m.sender.id}:${m.timestamp}:${m?.message?.text || m?.postback?.payload || ''}`);
      }
      for (const c of entry?.changes || []) {
        if (c?.value?.id) ids.push(`chg:${c.value.id}:${c.field || ''}`);
      }
    }
    if (ids.length > 0) return ids.join('|').slice(0, 500);
    // fallback: hash-like key from signature + payload size
    return `sig:${signature || 'none'}:${JSON.stringify(payload).length}`;
  } catch {
    return null;
  }
}

// Admin: get connection status
router.get('/status', requireAdmin, asyncHandler(async (_req, res) => {
  const account = await getActiveInstagramAccount();
  const settingsRes = await query(`SELECT key, value FROM system_settings WHERE key IN ('meta_oauth_state')`);
  res.json({
    configured: Boolean(env.meta.appId && env.meta.appSecret && env.meta.verifyToken),
    appId: env.meta.appId ? `${env.meta.appId.slice(0, 4)}...` : null,
    graphApiVersion: env.meta.graphApiVersion,
    redirectUri: env.meta.oauthRedirectUri,
    scopes: env.meta.requiredScopes,
    connectedAccount: account ? {
      id: account.id,
      ig_user_id: account.ig_user_id,
      username: account.username,
      name: account.name,
      is_active: account.is_active,
      token_expires_at: account.token_expires_at,
      has_token: Boolean(account.access_token_encrypted),
    } : null,
  });
}));

// Admin: start OAuth
router.get('/oauth/start', requireAdmin, asyncHandler(async (req, res) => {
  if (!env.meta.appId || !env.meta.appSecret) {
    return res.status(400).json({ error: 'META_APP_ID and META_APP_SECRET must be configured' });
  }
  const state = randomToken(16);
  await query(
    `INSERT INTO system_settings (key, value, updated_at) VALUES ('meta_oauth_state', $1, NOW())
     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=NOW()`,
    [JSON.stringify({ state, adminId: req.admin.id, createdAt: new Date().toISOString() })]
  );
  const url = getOAuthUrl(state);
  res.json({ url });
}));

// Admin: OAuth callback
router.get('/oauth/callback', asyncHandler(async (req, res) => {
  const { code, state, error, error_description } = req.query;
  if (error) {
    return res.status(400).send(`Meta OAuth error: ${error} - ${error_description || ''}`);
  }
  const saved = (await query(`SELECT value FROM system_settings WHERE key='meta_oauth_state'`)).rows[0]?.value;
  if (!saved?.state || saved.state !== state) {
    return res.status(400).send('Invalid OAuth state. Please try connecting again.');
  }

  const tokenData = await exchangeCodeForToken(String(code));
  const shortToken = tokenData.access_token;
  let longToken = shortToken;
  let expiresIn = tokenData.expires_in || null;
  try {
    const longData = await exchangeForLongLivedToken(shortToken);
    if (longData?.access_token) {
      longToken = longData.access_token;
      expiresIn = longData.expires_in || expiresIn;
    }
  } catch (e) {
    // Non-fatal; keep short token.
  }

  const pages = await getPages(longToken);
  const page = (pages?.data || []).find((p) => p.instagram_business_account?.id) || (pages?.data || [])[0];
  if (!page) {
    return res.status(400).send('No Facebook Page found. Ensure your Instagram account is a Professional account connected to a Facebook Page.');
  }
  const ig = page.instagram_business_account;
  if (!ig?.id) {
    return res.status(400).send('Connected Page has no instagram_business_account. Connect an Instagram Professional account to the Page.');
  }

  let igProfile = { username: ig.username || null, name: ig.name || null };
  try {
    const prof = await getInstagramProfile(ig.id, page.access_token || longToken);
    igProfile = { username: prof.username || igProfile.username, name: prof.name || igProfile.name, profile_picture_url: prof.profile_picture_url };
  } catch {}

  const encrypted = encryptText(page.access_token || longToken);
  const tokenExpiresAt = expiresIn ? new Date(Date.now() + Number(expiresIn) * 1000) : null;

  const existing = await query('SELECT id FROM instagram_accounts WHERE ig_user_id=$1', [String(ig.id)]);
  if (existing.rows[0]) {
    await query(
      `UPDATE instagram_accounts SET page_id=$2, username=$3, name=$4, access_token_encrypted=$5, token_expires_at=$6, is_active=TRUE, metadata=$7, updated_at=NOW() WHERE ig_user_id=$1`,
      [String(ig.id), page.id, igProfile.username, igProfile.name, encrypted, tokenExpiresAt, JSON.stringify({ pageName: page.name, profile: igProfile })]
    );
  } else {
    await query(
      `INSERT INTO instagram_accounts (ig_user_id, page_id, username, name, access_token_encrypted, token_expires_at, is_active, connected_by_admin_id, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,TRUE,$7,$8)`,
      [String(ig.id), page.id, igProfile.username, igProfile.name, encrypted, tokenExpiresAt, saved?.adminId || null, JSON.stringify({ pageName: page.name, profile: igProfile })]
    );
  }

  await logActivity('admin', saved?.adminId || null, 'meta_account_connected', 'instagram_account', String(ig.id), { username: igProfile.username, pageId: page.id });
  res.send('<html><body style="font-family:sans-serif;padding:40px;background:#0b1020;color:#e8ecf7"><h2>Instagram account connected.</h2><p>You can close this window and return to the dashboard.</p><script>setTimeout(()=>window.close(),1500)</script></body></html>');
}));

// Admin: disconnect/deactivate
router.post('/disconnect', requireAdmin, asyncHandler(async (req, res) => {
  await query('UPDATE instagram_accounts SET is_active=FALSE, updated_at=NOW() WHERE is_active=TRUE');
  await logActivity('admin', req.admin.id, 'meta_account_disconnected', 'instagram_account', null, {});
  res.json({ ok: true });
}));

export default router;
