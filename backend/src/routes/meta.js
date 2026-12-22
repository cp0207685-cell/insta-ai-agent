import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';
import { verifyMetaSignature, encryptText, decryptText, randomToken } from '../utils/crypto.js';
import { storeWebhookEvent, enqueueWebhookProcessing, logActivity, syncInstagramInbox } from '../services/inboxService.js';
import {
  getOAuthUrl,
  exchangeCodeForToken,
  exchangeForLongLivedToken,
  getPages,
  getInstagramProfile,
  getInstagramLoginMe,
  getPageSubscribedApps,
  subscribePageWebhook,
  debugMetaToken,
} from '../services/metaService.js';
import { requireAdmin } from '../middleware/auth.js';
import { query } from '../config/db.js';
import { getActiveInstagramAccount, upsertConnectedInstagramAccount } from '../services/conversationService.js';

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
  res.json({
    configured: Boolean(env.meta.appId && env.meta.appSecret && env.meta.verifyToken && !String(env.meta.verifyToken).includes('change-this')),
    hasAppId: Boolean(env.meta.appId),
    hasAppSecret: Boolean(env.meta.appSecret),
    hasVerifyToken: Boolean(env.meta.verifyToken && !String(env.meta.verifyToken).includes('change-this')),
    appId: env.meta.appId ? `${env.meta.appId.slice(0, 4)}...` : null,
    graphApiVersion: env.meta.graphApiVersion,
    redirectUri: env.meta.oauthRedirectUri,
    webhookUrl: `${env.appBaseUrl}/api/meta/webhook`,
    scopes: env.meta.requiredScopes,
    connectedAccount: account ? {
      id: account.id,
      ig_user_id: account.ig_user_id,
      username: account.username,
      name: account.name,
      is_active: account.is_active,
      token_expires_at: account.token_expires_at,
      has_token: Boolean(account.access_token_encrypted),
      api_host: account.metadata?.apiHost || 'graph.facebook.com',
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

  await upsertConnectedInstagramAccount({
    igUserId: ig.id,
    pageId: page.id,
    username: igProfile.username,
    name: igProfile.name,
    accessTokenEncrypted: encrypted,
    tokenExpiresAt,
    connectedByAdminId: saved?.adminId || null,
    metadata: { pageName: page.name, profile: igProfile, apiHost: 'graph.facebook.com', connectedVia: 'oauth' },
  });

  await logActivity('admin', saved?.adminId || null, 'meta_account_connected', 'instagram_account', String(ig.id), { username: igProfile.username, pageId: page.id });
  res.send('<html><body style="font-family:sans-serif;padding:40px;background:#000000;color:#e4e4e7"><h2>Instagram account connected.</h2><p>You can close this window and return to the dashboard.</p><script>setTimeout(()=>window.close(),1500)</script></body></html>');
}));

// Admin: manual connect (for system-user / Page / Instagram Login token)
router.post('/manual-connect', requireAdmin, asyncHandler(async (req, res) => {
  const { accessToken, igUserId } = req.body || {};
  const cleanToken = typeof accessToken === 'string' ? accessToken.trim() : '';
  if (!cleanToken) return res.status(400).json({ error: 'accessToken is required' });

  let page = null;
  let ig = null;
  let apiHost = cleanToken.startsWith('IG') ? 'graph.instagram.com' : 'graph.facebook.com';

  if (apiHost === 'graph.facebook.com') {
    try {
      const pages = await getPages(cleanToken);
      page = (pages?.data || []).find((p) => p.instagram_business_account?.id) || null;
      if (page?.instagram_business_account) ig = page.instagram_business_account;
    } catch {}

    if (!ig) {
      try {
        const r = await fetch(`https://graph.facebook.com/${env.meta.graphApiVersion}/me/assigned_instagram_accounts?fields=id,username,name&access_token=${encodeURIComponent(cleanToken)}`);
        const d = await r.json();
        const found = (d?.data || []).find((x) => !igUserId || String(x.id) === String(igUserId)) || (d?.data || [])[0];
        if (found?.id) ig = { id: found.id, username: found.username || null, name: found.name || null };
      } catch {}
    }
  }

  // Try Instagram Login API host if IG token or Facebook discovery returned nothing
  if (!ig) {
    try {
      const me = await getInstagramLoginMe(cleanToken);
      const meId = me?.user_id || me?.id;
      if (meId) {
        apiHost = 'graph.instagram.com';
        ig = { id: String(meId), username: me.username || null, name: me.name || null, profile_picture_url: me.profile_picture_url || null };
      }
    } catch {}
  }

  if (!ig?.id && igUserId) {
    ig = { id: String(igUserId).trim() };
  }
  if (!ig?.id) {
    return res.status(400).json({ error: 'Could not discover an Instagram account for this token. Verify the token permissions or also provide your Instagram User ID.' });
  }

  let igProfile = { username: ig.username || null, name: ig.name || null, profile_picture_url: ig.profile_picture_url || null };
  try {
    const prof = await getInstagramProfile(ig.id, cleanToken, apiHost);
    igProfile = {
      username: prof.username || igProfile.username,
      name: prof.name || igProfile.name,
      profile_picture_url: prof.profile_picture_url || igProfile.profile_picture_url || null,
    };
  } catch {}

  const encrypted = encryptText(cleanToken);
  const savedAccount = await upsertConnectedInstagramAccount({
    igUserId: ig.id,
    pageId: page?.id || null,
    username: igProfile.username,
    name: igProfile.name,
    accessTokenEncrypted: encrypted,
    connectedByAdminId: req.admin.id,
    metadata: { pageName: page?.name || null, profile: igProfile, apiHost, connectedVia: 'manual_token' },
  });

  try {
    await subscribePageWebhook(ig.id, cleanToken, apiHost, { isInstagramNode: true });
    if (savedAccount.page_id && apiHost === 'graph.facebook.com') {
      await subscribePageWebhook(savedAccount.page_id, page?.access_token || cleanToken, 'graph.facebook.com');
    }
  } catch {}

  await logActivity('admin', req.admin.id, 'meta_account_connected_manual', 'instagram_account', String(ig.id), {
    username: igProfile.username,
    pageId: savedAccount.page_id,
    apiHost,
  });
  res.json({
    ok: true,
    account: {
      ig_user_id: String(ig.id),
      username: igProfile.username,
      name: igProfile.name,
      page_id: savedAccount.page_id,
      api_host: apiHost,
    },
  });
}));

// Admin: verify stored token, inspect scopes/app_id, and subscribe IG/Page webhooks
router.post('/verify-connection', requireAdmin, asyncHandler(async (req, res) => {
  const account = await getActiveInstagramAccount();
  if (!account) {
    return res.status(400).json({ ok: false, error: 'No Instagram account connected yet.' });
  }
  const token = account.access_token_encrypted ? decryptText(account.access_token_encrypted) : null;
  if (!token) {
    return res.status(400).json({ ok: false, error: 'Connected account has no stored access token.' });
  }
  const apiHost = account.metadata?.apiHost || 'graph.facebook.com';
  let igProfile = null;
  let tokenError = null;
  try {
    igProfile = await getInstagramProfile(account.ig_user_id, token, apiHost);
  } catch (err) {
    tokenError = err.message;
  }

  let tokenInfo = null;
  try {
    const dbg = await debugMetaToken(token);
    if (dbg?.data) {
      tokenInfo = {
        app_id: dbg.data.app_id || null,
        type: dbg.data.type || null,
        is_valid: dbg.data.is_valid,
        scopes: dbg.data.scopes || [],
        expires_at: dbg.data.expires_at ? new Date(dbg.data.expires_at * 1000).toISOString() : null,
      };
    }
  } catch {}

  let pageId = account.page_id || null;
  let pageToken = token;
  if (!tokenError && !pageId && apiHost === 'graph.facebook.com') {
    try {
      const pages = await getPages(token);
      const matched = (pages?.data || []).find((p) => String(p.instagram_business_account?.id) === String(account.ig_user_id))
        || (pages?.data || []).find((p) => p.instagram_business_account?.id);
      if (matched?.id) {
        pageId = matched.id;
        if (matched.access_token) pageToken = matched.access_token;
        await query('UPDATE instagram_accounts SET page_id=$2, updated_at=NOW() WHERE id=$1', [account.id, pageId]);
      }
    } catch {}
  }

  let igSubscribedApps = null;
  let igSubscribedNow = false;
  let igSubError = null;
  if (!tokenError) {
    try {
      const subRes = await getPageSubscribedApps(account.ig_user_id, token, apiHost);
      igSubscribedApps = subRes?.data || [];
      const hasThisApp = igSubscribedApps.some((a) => !env.meta.appId || String(a.id) === String(env.meta.appId));
      if (!hasThisApp || igSubscribedApps.length === 0) {
        await subscribePageWebhook(account.ig_user_id, token, apiHost, { isInstagramNode: true });
        igSubscribedNow = true;
        const afterRes = await getPageSubscribedApps(account.ig_user_id, token, apiHost);
        igSubscribedApps = afterRes?.data || [];
      }
    } catch (err) {
      igSubError = err.message;
    }
  }

  let subscribedApps = null;
  let subscriptionError = null;
  let subscribedNow = false;
  if (!tokenError && pageId && apiHost === 'graph.facebook.com') {
    try {
      const subRes = await getPageSubscribedApps(pageId, pageToken, 'graph.facebook.com');
      subscribedApps = subRes?.data || [];
      const hasThisApp = subscribedApps.some((a) => String(a.id) === String(env.meta.appId));
      if (!hasThisApp) {
        await subscribePageWebhook(pageId, pageToken, 'graph.facebook.com');
        subscribedNow = true;
        const afterRes = await getPageSubscribedApps(pageId, pageToken, 'graph.facebook.com');
        subscribedApps = afterRes?.data || [];
      }
    } catch (err) {
      subscriptionError = err.message;
    }
  }

  await logActivity('admin', req.admin.id, 'meta_connection_verified', 'instagram_account', account.ig_user_id, {
    tokenValid: !tokenError,
    tokenError,
    tokenAppId: tokenInfo?.app_id || null,
    scopes: tokenInfo?.scopes || null,
    pageId,
    igSubscribedNow,
    igSubError,
    subscribedNow,
    subscriptionError,
  }, tokenError ? 'warn' : 'info');

  res.json({
    ok: !tokenError,
    tokenValid: !tokenError,
    tokenError,
    tokenInfo,
    apiHost,
    pageId,
    igProfile: igProfile ? { id: igProfile.id || igProfile.user_id, username: igProfile.username, name: igProfile.name } : null,
    igSubscribedApps: igSubscribedApps ? igSubscribedApps.map((a) => ({ id: a.id, name: a.name, subscribed_fields: a.subscribed_fields })) : null,
    igSubscribedNow,
    igSubError,
    subscribedApps: subscribedApps ? subscribedApps.map((a) => ({ id: a.id, name: a.name, subscribed_fields: a.subscribed_fields })) : null,
    subscribedNow,
    subscriptionError,
  });
}));

// Admin: sync Instagram DMs via Graph API now
router.post('/sync-inbox', requireAdmin, asyncHandler(async (req, res) => {
  const result = await syncInstagramInbox({ autoEnqueue: true, maxAgeMinutes: 1440 });
  await logActivity('admin', req.admin.id, 'meta_inbox_synced', 'instagram_account', null, result);
  res.json(result);
}));

// Admin: disconnect/deactivate
router.post('/disconnect', requireAdmin, asyncHandler(async (req, res) => {
  await query('UPDATE instagram_accounts SET is_active=FALSE, updated_at=NOW() WHERE is_active=TRUE');
  await logActivity('admin', req.admin.id, 'meta_account_disconnected', 'instagram_account', null, {});
  res.json({ ok: true });
}));

export default router;
