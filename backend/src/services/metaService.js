import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

function getGraphRoot(apiHost = 'graph.facebook.com') {
  const host = apiHost === 'graph.instagram.com' ? 'graph.instagram.com' : 'graph.facebook.com';
  return `https://${host}/${env.meta.graphApiVersion}`;
}

function buildUrl(path, params = {}, apiHost = 'graph.facebook.com') {
  const url = new URL(`${getGraphRoot(apiHost)}${path.startsWith('/') ? '' : '/'}${path}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  }
  return url.toString();
}

async function graphRequest(path, { method = 'GET', params, body, accessToken, apiHost = 'graph.facebook.com' } = {}) {
  const url = buildUrl(path, { ...(params || {}), ...(method === 'GET' && accessToken ? { access_token: accessToken } : {}) }, apiHost);
  const headers = { 'Content-Type': 'application/json' };
  const options = { method, headers, signal: AbortSignal.timeout(20000) };
  if (method !== 'GET') {
    const payload = { ...(body || {}) };
    if (accessToken) payload.access_token = accessToken;
    options.body = JSON.stringify(payload);
  }
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Meta API error (${res.status})`);
    err.status = res.status;
    err.meta = data?.error || data;
    throw err;
  }
  return data;
}

export function getOAuthUrl(state) {
  const url = new URL(`https://www.facebook.com/${env.meta.graphApiVersion}/dialog/oauth`);
  url.searchParams.set('client_id', env.meta.appId);
  url.searchParams.set('redirect_uri', env.meta.oauthRedirectUri);
  url.searchParams.set('state', state);
  url.searchParams.set('response_type', 'code');
  if (env.meta.configId) {
    url.searchParams.set('config_id', env.meta.configId);
  } else {
    url.searchParams.set('scope', env.meta.requiredScopes.join(','));
  }
  return url.toString();
}

export async function exchangeCodeForToken(code) {
  return graphRequest('/oauth/access_token', {
    method: 'GET',
    params: {
      client_id: env.meta.appId,
      client_secret: env.meta.appSecret,
      redirect_uri: env.meta.oauthRedirectUri,
      code,
    },
  });
}

export async function exchangeForLongLivedToken(shortLivedToken) {
  return graphRequest('/oauth/access_token', {
    method: 'GET',
    params: {
      grant_type: 'fb_exchange_token',
      client_id: env.meta.appId,
      client_secret: env.meta.appSecret,
      fb_exchange_token: shortLivedToken,
    },
  });
}

export async function getPages(accessToken) {
  return graphRequest('/me/accounts', { method: 'GET', params: { fields: 'id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}' }, accessToken });
}

export async function getInstagramProfile(igUserId, accessToken, apiHost = 'graph.facebook.com') {
  const fields = apiHost === 'graph.instagram.com'
    ? 'user_id,username,name,profile_picture_url,followers_count,media_count'
    : 'id,username,name,profile_picture_url,followers_count,media_count';
  return graphRequest(`/${igUserId}`, {
    method: 'GET',
    params: { fields },
    accessToken,
    apiHost,
  });
}

export async function getInstagramLoginMe(accessToken) {
  return graphRequest('/me', {
    method: 'GET',
    params: { fields: 'user_id,username,name,profile_picture_url' },
    accessToken,
    apiHost: 'graph.instagram.com',
  });
}

export async function getPageSubscribedApps(pageId, accessToken, apiHost = 'graph.facebook.com') {
  return graphRequest(`/${pageId}/subscribed_apps`, {
    method: 'GET',
    accessToken,
    apiHost,
  });
}

export async function subscribePageWebhook(targetId, accessToken, apiHost = 'graph.facebook.com', { isInstagramNode = false } = {}) {
  const fields = isInstagramNode
    ? ['messages', 'messaging_postbacks', 'messaging_optins', 'messaging_seen']
    : ['messages', 'messaging_postbacks', 'messaging_optins', 'message_reads'];
  try {
    return await graphRequest(`/${targetId}/subscribed_apps`, {
      method: 'POST',
      accessToken,
      apiHost,
      body: { subscribed_fields: fields },
    });
  } catch (err) {
    // Fallback to minimal required field (`messages`) if an optional field is rejected
    return graphRequest(`/${targetId}/subscribed_apps`, {
      method: 'POST',
      accessToken,
      apiHost,
      body: { subscribed_fields: ['messages'] },
    });
  }
}

export async function debugMetaToken(inputToken) {
  if (!env.meta.appId || !env.meta.appSecret || !inputToken) return null;
  const appToken = `${env.meta.appId}|${env.meta.appSecret}`;
  return graphRequest('/debug_token', {
    method: 'GET',
    params: { input_token: inputToken },
    accessToken: appToken,
    apiHost: 'graph.facebook.com',
  });
}

export async function sendInstagramMessage({ igUserId, recipientId, text, accessToken, messagingType = 'RESPONSE', tag = null, apiHost = 'graph.facebook.com' }) {
  // Instagram messaging uses the IG professional account ID (or /me on graph.instagram.com).
  const body = {
    recipient: { id: recipientId },
    message: { text },
    messaging_type: messagingType,
  };
  if (tag) body.tag = tag;
  const endpoint = apiHost === 'graph.instagram.com' ? '/me/messages' : `/${igUserId}/messages`;
  const data = await graphRequest(endpoint, { method: 'POST', accessToken, body, apiHost });
  return data; // { recipient_id, message_id }
}

export async function sendSenderAction({ igUserId, recipientId, senderAction, accessToken, apiHost = 'graph.facebook.com' }) {
  // sender_action: typing_on, typing_off, mark_seen
  try {
    const endpoint = apiHost === 'graph.instagram.com' ? '/me/messages' : `/${igUserId}/messages`;
    return await graphRequest(endpoint, {
      method: 'POST',
      accessToken,
      apiHost,
      body: {
        recipient: { id: recipientId },
        sender_action: senderAction,
      },
    });
  } catch (err) {
    // Sender actions are not always supported; log but don't fail the flow.
    logger.warn('Sender action failed (non-fatal)', { senderAction, error: err.message, meta: err.meta });
    return { ok: false, error: err.message, meta: err.meta };
  }
}

export async function fetchConversationMessages({ igUserId, accessToken, platform = 'instagram', apiHost = 'graph.facebook.com' }) {
  const endpoint = apiHost === 'graph.instagram.com' ? '/me/conversations' : `/${igUserId}/conversations`;
  return graphRequest(endpoint, {
    method: 'GET',
    params: { platform, fields: 'id,updated_time,participants,messages.limit(15){id,created_time,from,to,message}' },
    accessToken,
    apiHost,
  });
}

export function parseWebhookPayload(body) {
  // Returns normalized message events.
  const events = [];
  for (const entry of body?.entry || []) {
    const igUserId = entry.id;
    const messagingEvents = entry.messaging || [];
    for (const m of messagingEvents) {
      const base = {
        igUserId: igUserId ? String(igUserId) : null,
        senderId: m?.sender?.id ? String(m.sender.id) : null,
        recipientId: m?.recipient?.id ? String(m.recipient.id) : null,
        timestamp: m?.timestamp ? new Date(m.timestamp) : new Date(),
        raw: m,
      };
      if (m.message) {
        events.push({
          ...base,
          type: 'message',
          mid: m.message.mid || null,
          text: m.message.text ?? null,
          attachments: m.message.attachments || [],
          isEcho: Boolean(m.message.is_echo),
          quickReply: m.message.quick_reply || null,
          replyTo: m.message.reply_to || null,
        });
      } else if (m.postback) {
        events.push({
          ...base,
          type: 'postback',
          mid: m.postback.mid || null,
          text: m.postback.payload || m.postback.title || null,
          attachments: [],
          isEcho: false,
        });
      } else if (m.read) {
        events.push({ ...base, type: 'read', mid: null, text: null, attachments: [] });
      } else if (m.reaction) {
        events.push({ ...base, type: 'reaction', mid: m.reaction.mid || null, text: m.reaction.action || null, attachments: [] });
      } else {
        events.push({ ...base, type: 'unknown', mid: null, text: null, attachments: [] });
      }
    }
    // Some Instagram webhooks may deliver changes; capture as unknown for visibility.
    for (const change of entry.changes || []) {
      events.push({
        igUserId: igUserId ? String(igUserId) : null,
        senderId: change?.value?.from?.id ? String(change.value.from.id) : null,
        recipientId: null,
        timestamp: new Date(),
        type: 'change',
        mid: change?.value?.id ? String(change.value.id) : null,
        text: change?.value?.message || null,
        attachments: [],
        raw: change,
        isEcho: false,
      });
    }
  }
  return events;
}

export function isWithinMessagingWindow(lastInboundAt) {
  if (!lastInboundAt) return false;
  const last = new Date(lastInboundAt).getTime();
  const now = Date.now();
  return now - last <= 24 * 60 * 60 * 1000;
}
