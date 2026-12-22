import { query } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { emit } from './realtime.js';
import { getAISettings } from './settingsService.js';
import { parseWebhookPayload, sendInstagramMessage, sendSenderAction, isWithinMessagingWindow, getInstagramProfile, fetchConversationMessages } from './metaService.js';
import { getActiveInstagramAccount, upsertInstagramUser, getOrCreateConversation, getConversationById, markManualActivity, getModeRow } from './conversationService.js';
import { enqueueJob, scheduleAutoResume } from './queueService.js';
import { generateAIReply, generateReplyFromAdminDraft, extractAndStoreSimpleMemory } from './aiService.js';
import { decryptText } from '../utils/crypto.js';

export async function storeWebhookEvent({ source = 'meta_instagram', signatureValid, payload, headers, eventType = null, externalEventKey = null }) {
  const res = await query(
    `INSERT INTO webhook_events (source, external_event_key, signature_valid, event_type, payload, headers, processing_status)
     VALUES ($1,$2,$3,$4,$5,$6,'received')
     ON CONFLICT (external_event_key) WHERE external_event_key IS NOT NULL
     DO NOTHING
     RETURNING *`,
    [source, externalEventKey, signatureValid, eventType, JSON.stringify(payload || {}), JSON.stringify(headers || {})]
  );
  if (res.rows[0]) return { event: res.rows[0], duplicate: false };
  const existing = externalEventKey
    ? (await query('SELECT * FROM webhook_events WHERE external_event_key=$1', [externalEventKey])).rows[0]
    : null;
  if (existing) {
    await query(`UPDATE webhook_events SET processing_status='duplicate', processed_at=NOW() WHERE id=$1`, [existing.id]).catch(() => {});
  }
  return { event: existing, duplicate: true };
}

export async function enqueueWebhookProcessing(webhookEventId) {
  return enqueueJob({
    jobType: 'process_webhook_event',
    payload: { webhookEventId },
    dedupeKey: `webhook:${webhookEventId}`,
  });
}

export async function processWebhookEventJob(payload) {
  const { webhookEventId } = payload;
  const res = await query('SELECT * FROM webhook_events WHERE id=$1', [webhookEventId]);
  const event = res.rows[0];
  if (!event) return { skipped: true, reason: 'webhook_event_not_found' };
  if (event.processing_status === 'processed') return { skipped: true, reason: 'already_processed' };

  try {
    const body = event.payload;
    const normalized = parseWebhookPayload(body);
    const results = [];
    for (const item of normalized) {
      // Ignore echoes (our own sends) but record if needed.
      if (item.type === 'message' && item.isEcho) {
        await logActivity('meta', null, 'webhook_echo_ignored', 'webhook_event', webhookEventId, { mid: item.mid });
        results.push({ type: 'echo_ignored', mid: item.mid });
        continue;
      }
      if (item.type === 'read' || item.type === 'unknown') {
        await logActivity('meta', null, `webhook_${item.type}_received`, 'webhook_event', webhookEventId, { senderId: item.senderId });
        results.push({ type: item.type, ignored: true });
        continue;
      }
      if (item.type === 'message' || item.type === 'postback' || item.type === 'change') {
        const r = await handleInboundMessageEvent(item, event);
        results.push(r);
      } else {
        results.push({ type: item.type, ignored: true });
      }
    }
    await query(`UPDATE webhook_events SET processing_status='processed', processed_at=NOW(), error_message=NULL WHERE id=$1`, [webhookEventId]);
    return { processed: true, results };
  } catch (err) {
    await query(`UPDATE webhook_events SET processing_status='failed', error_message=$2, processed_at=NOW() WHERE id=$1`, [webhookEventId, String(err.message).slice(0, 2000)]);
    throw err;
  }
}

async function handleInboundMessageEvent(item, webhookEvent) {
  // Resolve Instagram business account. Prefer matching account, fall back to active account.
  let igAccount = null;
  if (item.igUserId) {
    const found = await query('SELECT * FROM instagram_accounts WHERE ig_user_id=$1', [item.igUserId]);
    igAccount = found.rows[0] || null;
  }
  if (!igAccount) igAccount = await getActiveInstagramAccount();
  if (!igAccount) {
    // Store as pending/unmapped so it's not lost.
    await logActivity('system', null, 'inbound_unmapped_account', 'webhook_event', webhookEvent.id, {
      igUserId: item.igUserId,
      senderId: item.senderId,
      reason: 'No connected Instagram account found. Connect Meta account in dashboard.',
      text: item.text,
    });
    emit('dashboard:alert', { type: 'warning', message: 'Received webhook event but no connected Instagram account is configured.' });
    return { status: 'pending', reason: 'no_connected_instagram_account' };
  }

  const senderId = item.senderId;
  if (!senderId) {
    await logActivity('system', null, 'inbound_missing_sender', 'webhook_event', webhookEvent.id, { rawType: item.type });
    return { status: 'ignored', reason: 'missing_sender' };
  }

  let igUser = await upsertInstagramUser({ igSenderId: senderId });
  if (!igUser.username && igAccount.access_token_encrypted) {
    try {
      const token = decryptText(igAccount.access_token_encrypted);
      const apiHost = igAccount.metadata?.apiHost || 'graph.facebook.com';
      const prof = await getInstagramProfile(senderId, token, apiHost);
      if (prof?.username || prof?.name) {
        igUser = await upsertInstagramUser({
          igSenderId: senderId,
          username: prof.username || null,
          name: prof.name || null,
          profilePicUrl: prof.profile_picture_url || null,
        });
      }
    } catch {}
  }
  const windowExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const conversation = await getOrCreateConversation({
    instagramAccountId: igAccount.id,
    instagramUserId: igUser.id,
    windowExpiresAt,
  });

  // Dedupe message by IG message id
  if (item.mid) {
    const dup = await query('SELECT id FROM messages WHERE ig_message_id=$1', [item.mid]);
    if (dup.rows[0]) {
      return { status: 'duplicate', messageId: dup.rows[0].id };
    }
  }

  const contentText = item.text || (item.attachments?.length ? `[Attachment: ${item.attachments.map((a) => a.type || 'file').join(', ')}]` : null);
  const messageType = item.attachments?.length ? (item.attachments[0].type || 'attachment') : 'text';

  // If content is not accessible, create pending record.
  const isRestricted = !contentText && (!item.attachments || item.attachments.length === 0);
  const msgRes = await query(
    `INSERT INTO messages (conversation_id, direction, sender_type, ig_message_id, message_type, content_text, attachments, raw_payload, status)
     VALUES ($1,'inbound','user',$2,$3,$4,$5,$6,$7)
     RETURNING *`,
    [
      conversation.id,
      item.mid,
      messageType,
      contentText,
      JSON.stringify(item.attachments || []),
      JSON.stringify(item.raw || {}),
      isRestricted ? 'pending' : 'received',
    ]
  );
  const inboundMessage = msgRes.rows[0];

  await query(
    `UPDATE conversations
     SET last_message_at=NOW(), last_inbound_at=NOW(), unread_count=unread_count+1, window_expires_at=$2,
         last_message_preview=$3, last_message_direction='inbound', status=$4, updated_at=NOW(), last_error=NULL
     WHERE id=$1`,
    [conversation.id, windowExpiresAt, (contentText || '[Message request / restricted message]').slice(0, 200), isRestricted ? 'pending' : 'open']
  );

  await logActivity('meta', senderId, 'inbound_message_received', 'conversation', conversation.id, {
    messageId: inboundMessage.id,
    igMessageId: item.mid,
    type: item.type,
    restricted: isRestricted,
  });

  emit('conversation:updated', { conversationId: conversation.id });
  emit('message:new', { conversationId: conversation.id, message: inboundMessage });

  if (isRestricted) {
    await logActivity('system', null, 'message_request_restricted', 'conversation', conversation.id, {
      reason: 'Meta webhook did not include accessible message content. The request is shown as pending for manual review.',
    });
    return { status: 'pending', reason: 'restricted_or_inaccessible_message' };
  }

  // Enqueue AI processing (serialized per conversation).
  await enqueueJob({
    jobType: 'process_inbound_message',
    conversationId: conversation.id,
    payload: { conversationId: conversation.id, inboundMessageId: inboundMessage.id },
    dedupeKey: item.mid ? `inbound:${item.mid}` : `inbound-msg:${inboundMessage.id}`,
    maxAttempts: 5,
  });

  return { status: 'queued', conversationId: conversation.id, messageId: inboundMessage.id };
}

export async function processInboundMessageJob(payload) {
  const { conversationId, inboundMessageId } = payload;
  const conversation = await getConversationById(conversationId);
  if (!conversation) return { skipped: true, reason: 'conversation_not_found' };

  const settings = await getAISettings();
  const modeRow = await getModeRow(conversationId);
  const mode = modeRow?.mode || conversation.mode;

  // Reload message
  const msgRes = await query('SELECT * FROM messages WHERE id=$1', [inboundMessageId]);
  const inbound = msgRes.rows[0];
  if (!inbound) return { skipped: true, reason: 'message_not_found' };
  if (inbound.status === 'replied' || inbound.status === 'skipped') return { skipped: true, reason: 'already_handled' };

  // Safety checks
  if (settings.emergency_stop || !settings.global_ai_enabled) {
    await markInboundSkipped(inbound.id, 'Global AI is OFF or Emergency Stop is active');
    return { skipped: true, reason: 'global_ai_disabled' };
  }
  if (mode !== 'AI_ACTIVE' || !conversation.ai_enabled) {
    await markInboundSkipped(inbound.id, `Conversation mode is ${mode}; AI reply skipped`);
    return { skipped: true, reason: `mode_${mode}` };
  }

  // Messaging window check (24h standard)
  const canReply = isWithinMessagingWindow(conversation.last_inbound_at || inbound.created_at);
  if (!canReply) {
    await markConversationPendingWindow(conversation.id, 'Messaging window expired (24-hour window). Manual/API-approved action may be required.');
    await markInboundSkipped(inbound.id, 'Outside 24-hour messaging window');
    return { skipped: true, reason: 'outside_messaging_window' };
  }

  // Per-conversation lock
  const lock = await acquireConversationLock(conversationId);
  if (!lock.acquired) {
    // Retry later via queue backoff mechanism by throwing.
    throw new Error('Conversation is busy (processing lock not acquired)');
  }

  try {
    // Recheck latest state before sending
    const latest = await getConversationById(conversationId);
    const latestSettings = await getAISettings();
    const latestMode = (await getModeRow(conversationId))?.mode || latest.mode;
    if (latestSettings.emergency_stop || !latestSettings.global_ai_enabled) {
      await markInboundSkipped(inbound.id, 'Global AI disabled before send');
      return { skipped: true, reason: 'global_ai_disabled_late' };
    }
    if (latestMode !== 'AI_ACTIVE') {
      await markInboundSkipped(inbound.id, `Mode changed to ${latestMode} before send`);
      return { skipped: true, reason: 'mode_changed' };
    }

    emit('conversation:typing', { conversationId, state: 'scanning' });
    emit('conversation:typing', { conversationId, state: 'reading' });
    emit('conversation:typing', { conversationId, state: 'understanding' });

    // Optional: mark seen / typing on
    const account = (await query('SELECT * FROM instagram_accounts WHERE id=$1', [latest.instagram_account_id])).rows[0];
    const accessToken = account?.access_token_encrypted ? decryptText(account.access_token_encrypted) : null;
    const apiHost = account?.metadata?.apiHost || 'graph.facebook.com';
    if (accessToken && latestSettings.typing_indicator_enabled) {
      await sendSenderAction({ igUserId: account.ig_user_id, recipientId: latest.ig_sender_id, senderAction: 'mark_seen', accessToken, apiHost });
      await sendSenderAction({ igUserId: account.ig_user_id, recipientId: latest.ig_sender_id, senderAction: 'typing_on', accessToken, apiHost });
    }

    emit('conversation:typing', { conversationId, state: 'generating' });
    const ai = await generateAIReply({ conversation: latest, triggerMessageText: inbound.content_text });

    // Final pre-send recheck
    const finalSettings = await getAISettings();
    const finalMode = (await getModeRow(conversationId))?.mode || (await getConversationById(conversationId)).mode;
    if (finalSettings.emergency_stop || !finalSettings.global_ai_enabled || finalMode !== 'AI_ACTIVE') {
      await markInboundSkipped(inbound.id, 'Blocked before send by latest settings/mode');
      return { skipped: true, reason: 'blocked_before_send' };
    }

    if (!accessToken) {
      throw new Error('Instagram account access token is not configured. Connect Meta account in dashboard.');
    }

    emit('conversation:typing', { conversationId, state: 'sending' });
    const sendResult = await sendInstagramMessage({
      igUserId: account.ig_user_id,
      recipientId: latest.ig_sender_id,
      text: ai.text,
      accessToken,
      messagingType: 'RESPONSE',
      apiHost,
    });

    const outRes = await query(
      `INSERT INTO messages (conversation_id, direction, sender_type, ig_message_id, message_type, content_text, raw_payload, generated_by_ai, generation_mode, status, meta_status, sent_at)
       VALUES ($1,'outbound','ai',$2,'text',$3,$4,TRUE,'AUTO_AI','sent',$5,NOW()) RETURNING *`,
      [conversationId, sendResult?.message_id || null, ai.text, JSON.stringify({ sendResult, usage: ai.usage, model: ai.model, provider: ai.provider }), 'sent']
    );
    const outMsg = outRes.rows[0];

    await query(
      `UPDATE conversations SET last_message_at=NOW(), last_outbound_at=NOW(), last_message_preview=$2, last_message_direction='outbound', unread_count=0, updated_at=NOW(), last_error=NULL
       WHERE id=$1`,
      [conversationId, ai.text.slice(0, 200)]
    );
    await query(`UPDATE messages SET status='replied' WHERE id=$1`, [inbound.id]);
    await extractAndStoreSimpleMemory({ conversation: latest, userMessage: inbound.content_text, aiReply: ai.text });

    await logActivity('ai', null, 'ai_reply_sent', 'conversation', conversationId, {
      inboundMessageId: inbound.id,
      outboundMessageId: outMsg.id,
      metaMessageId: sendResult?.message_id || null,
      provider: ai.provider,
      providerLabel: ai.providerLabel,
      model: ai.model,
    });

    emit('message:new', { conversationId, message: outMsg });
    emit('conversation:updated', { conversationId });
    emit('conversation:typing', { conversationId, state: 'idle' });

    return { sent: true, outboundMessageId: outMsg.id, metaMessageId: sendResult?.message_id || null };
  } catch (err) {
    await query(`UPDATE conversations SET last_error=$2, updated_at=NOW() WHERE id=$1`, [conversationId, String(err.message).slice(0, 1000)]);
    await logActivity('system', null, 'ai_reply_failed', 'conversation', conversationId, { error: err.message, inboundMessageId });
    emit('conversation:typing', { conversationId, state: 'error', error: err.message });
    emit('conversation:updated', { conversationId });
    throw err;
  } finally {
    await releaseConversationLock(conversationId, lock.token);
  }
}

async function acquireConversationLock(conversationId) {
  const token = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  // Use a row lock table emulation via system_settings as simple lock, or advisory lock.
  // Advisory locks are session-scoped; with pool it's tricky. Use DB row lock table pattern.
  const res = await query(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO NOTHING
     RETURNING key`,
    [`lock:conversation:${conversationId}`, JSON.stringify({ token, lockedAt: new Date().toISOString() })]
  );
  if (res.rows[0]) return { acquired: true, token };
  // Try stale lock takeover (>2 min)
  const stale = await query(
    `UPDATE system_settings
     SET value=$2, updated_at=NOW()
     WHERE key=$1 AND updated_at < NOW() - INTERVAL '2 minutes'
     RETURNING key`,
    [`lock:conversation:${conversationId}`, JSON.stringify({ token, lockedAt: new Date().toISOString(), staleTakeover: true })]
  );
  return { acquired: Boolean(stale.rows[0]), token };
}

async function releaseConversationLock(conversationId, token) {
  try {
    await query(`DELETE FROM system_settings WHERE key=$1 AND (value->>'token')=$2`, [`lock:conversation:${conversationId}`, token]);
  } catch {}
}

async function markInboundSkipped(messageId, reason) {
  await query(`UPDATE messages SET status='skipped', meta_error=$2 WHERE id=$1`, [messageId, reason]);
}

async function markConversationPendingWindow(conversationId, reason) {
  await query(`UPDATE conversations SET status='pending', last_error=$2, updated_at=NOW() WHERE id=$1`, [conversationId, reason]);
}

export async function logActivity(actorType, actorId, action, entityType, entityId, details = {}, level = 'info') {
  await query(
    `INSERT INTO activity_logs (actor_type, actor_id, action, entity_type, entity_id, level, details)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [actorType, actorId ? String(actorId) : null, action, entityType, entityId ? String(entityId) : null, level, JSON.stringify(details)]
  );
}

export async function processAutoResumeJob(payload) {
  const { conversationId } = payload;
  const conversation = await getConversationById(conversationId);
  if (!conversation) return { skipped: true, reason: 'conversation_not_found' };
  const modeRow = await getModeRow(conversationId);
  if (!modeRow) return { skipped: true, reason: 'mode_not_found' };
  if (modeRow.manual_takeover_permanent || !modeRow.auto_resume_enabled) {
    return { skipped: true, reason: 'manual_permanent_or_auto_resume_disabled' };
  }
  if (modeRow.mode !== 'MANUAL_MODE') {
    return { skipped: true, reason: 'not_manual_mode' };
  }
  // Verify inactivity window
  const lastAdmin = modeRow.last_admin_activity_at ? new Date(modeRow.last_admin_activity_at).getTime() : 0;
  const minutes = Number(modeRow.resume_after_minutes || 20);
  if (Date.now() - lastAdmin < minutes * 60 * 1000 - 5000) {
    // Reschedule remaining time
    const remainingMs = minutes * 60 * 1000 - (Date.now() - lastAdmin);
    const next = new Date(Date.now() + Math.max(5000, remainingMs));
    await scheduleAutoResume(conversationId, next);
    return { skipped: true, reason: 'admin_still_active_recently', rescheduledFor: next.toISOString() };
  }

  await query(`UPDATE conversations SET mode='AI_ACTIVE', manual_takeover_permanent=FALSE, updated_at=NOW() WHERE id=$1`, [conversationId]);
  await query(`UPDATE conversation_modes SET mode='AI_ACTIVE', next_resume_at=NULL, updated_at=NOW() WHERE conversation_id=$1`, [conversationId]);
  await logActivity('system', null, 'ai_auto_resumed', 'conversation', conversationId, { afterMinutes: minutes });
  emit('conversation:updated', { conversationId });
  emit('dashboard:alert', { type: 'info', message: `AI auto-resumed for conversation ${conversationId}` });

  // Generate an appropriate response only when necessary: check latest inbound is unanswered.
  const lastInbound = (await query(
    `SELECT * FROM messages WHERE conversation_id=$1 AND direction='inbound' ORDER BY created_at DESC LIMIT 1`,
    [conversationId]
  )).rows[0];
  const lastOutbound = (await query(
    `SELECT * FROM messages WHERE conversation_id=$1 AND direction='outbound' ORDER BY created_at DESC LIMIT 1`,
    [conversationId]
  )).rows[0];
  if (lastInbound && (!lastOutbound || new Date(lastInbound.created_at) > new Date(lastOutbound.created_at))) {
    await enqueueJob({
      jobType: 'process_inbound_message',
      conversationId,
      payload: { conversationId, inboundMessageId: lastInbound.id },
      dedupeKey: `resume-followup:${conversationId}:${lastInbound.id}`,
      maxAttempts: 5,
    });
    return { resumed: true, followupQueued: true };
  }
  return { resumed: true, followupQueued: false };
}

export async function markConversationRead(conversationId) {
  await query(`UPDATE conversations SET unread_count=0, updated_at=NOW() WHERE id=$1`, [conversationId]);
}

export async function syncInstagramInbox({ autoEnqueue = true, maxAgeMinutes = 180 } = {}) {
  const account = await getActiveInstagramAccount();
  if (!account || !account.access_token_encrypted) {
    return { ok: false, skipped: true, reason: 'no_connected_instagram_account' };
  }
  const accessToken = decryptText(account.access_token_encrypted);
  if (!accessToken) {
    return { ok: false, skipped: true, reason: 'missing_access_token' };
  }
  const apiHost = account.metadata?.apiHost || 'graph.facebook.com';
  let data;
  try {
    data = await fetchConversationMessages({
      igUserId: account.ig_user_id,
      accessToken,
      apiHost,
      platform: 'instagram',
    });
  } catch (err) {
    // Fallback to /me/conversations if /{ig_user_id}/conversations fails
    if (apiHost === 'graph.facebook.com' && account.page_id) {
      data = await fetchConversationMessages({
        igUserId: account.page_id,
        accessToken,
        apiHost,
        platform: 'instagram',
      });
    } else {
      throw err;
    }
  }

  const threads = data?.data || [];
  let newInbound = 0;
  let enqueued = 0;
  const nowMs = Date.now();
  const maxAgeMs = maxAgeMinutes * 60 * 1000;

  const isUs = (id) => {
    const s = String(id || '');
    return Boolean(s && (s === String(account.ig_user_id) || (account.page_id && s === String(account.page_id))));
  };

  for (const thread of threads) {
    const participants = thread?.participants?.data || [];
    const other = participants.find((p) => !isUs(p.id));
    const rawMsgs = (thread?.messages?.data || []).slice().reverse(); // oldest -> newest
    if (!rawMsgs.length) continue;

    // Resolve sender from participants or inbound message 'from'
    const firstInbound = rawMsgs.find((m) => m?.from?.id && !isUs(m.from.id));
    const senderId = other?.id ? String(other.id) : (firstInbound?.from?.id ? String(firstInbound.from.id) : null);
    if (!senderId) continue;

    const senderUsername = other?.username || firstInbound?.from?.username || null;
    const senderName = other?.name || firstInbound?.from?.name || null;

    const igUser = await upsertInstagramUser({
      igSenderId: senderId,
      username: senderUsername,
      name: senderName,
    });

    const latestMsg = rawMsgs[rawMsgs.length - 1];
    const latestInbound = [...rawMsgs].reverse().find((m) => m?.from?.id && !isUs(m.from.id));
    const latestInboundAt = latestInbound?.created_time ? new Date(latestInbound.created_time) : null;
    const windowExpiresAt = latestInboundAt ? new Date(latestInboundAt.getTime() + 24 * 60 * 60 * 1000) : null;

    const conversation = await getOrCreateConversation({
      instagramAccountId: account.id,
      instagramUserId: igUser.id,
      windowExpiresAt,
    });

    let newestInsertedInbound = null;

    for (const m of rawMsgs) {
      const mid = m?.id ? String(m.id) : null;
      const text = m?.message ? String(m.message) : null;
      if (!mid || !text) continue;

      const existing = await query('SELECT id FROM messages WHERE ig_message_id=$1', [mid]);
      if (existing.rows[0]) continue;

      const isFromUs = isUs(m?.from?.id);
      const createdAt = m?.created_time ? new Date(m.created_time) : new Date();

      const inserted = await query(
        `INSERT INTO messages (conversation_id, direction, sender_type, ig_message_id, message_type, content_text, raw_payload, status, sent_at, created_at)
         VALUES ($1,$2,$3,$4,'text',$5,$6,$7,$8,$9)
         ON CONFLICT (ig_message_id) WHERE ig_message_id IS NOT NULL DO NOTHING
         RETURNING *`,
        [
          conversation.id,
          isFromUs ? 'outbound' : 'inbound',
          isFromUs ? 'admin' : 'user',
          mid,
          text,
          JSON.stringify({ source: 'graph_sync', threadId: thread.id, raw: m }),
          isFromUs ? 'sent' : 'received',
          isFromUs ? createdAt : null,
          createdAt,
        ]
      );

      if (inserted.rows[0]) {
        if (!isFromUs) {
          newInbound += 1;
          newestInsertedInbound = inserted.rows[0];
          emit('message:new', { conversationId: conversation.id, message: inserted.rows[0] });
        }
      }
    }

    if (newestInsertedInbound) {
      await query(
        `UPDATE conversations
         SET last_message_at=GREATEST(COALESCE(last_message_at, $2), $2),
             last_inbound_at=GREATEST(COALESCE(last_inbound_at, $2), $2),
             window_expires_at=GREATEST(COALESCE(window_expires_at, $3), $3),
             unread_count=unread_count+1,
             last_message_preview=$4,
             last_message_direction='inbound',
             status='open',
             updated_at=NOW(),
             last_error=NULL
         WHERE id=$1`,
        [
          conversation.id,
          new Date(newestInsertedInbound.created_at),
          new Date(new Date(newestInsertedInbound.created_at).getTime() + 24 * 60 * 60 * 1000),
          String(newestInsertedInbound.content_text || '').slice(0, 200),
        ]
      );
      emit('conversation:updated', { conversationId: conversation.id });
    }

    // Check if the latest message in this thread is an unanswered recent inbound DM
    const isLatestInbound = latestMsg && !isUs(latestMsg?.from?.id);
    if (autoEnqueue && isLatestInbound && latestMsg?.id && latestMsg?.message) {
      const msgTimeMs = latestMsg.created_time ? new Date(latestMsg.created_time).getTime() : 0;
      if (msgTimeMs > 0 && nowMs - msgTimeMs <= maxAgeMs) {
        const dbMsg = (await query(`SELECT id, status FROM messages WHERE ig_message_id=$1`, [String(latestMsg.id)])).rows[0];
        if (dbMsg && dbMsg.status === 'received') {
          const job = await enqueueJob({
            jobType: 'process_inbound_message',
            conversationId: conversation.id,
            payload: { conversationId: conversation.id, inboundMessageId: dbMsg.id },
            dedupeKey: `inbound:${latestMsg.id}`,
            maxAttempts: 5,
          });
          if (job) enqueued += 1;
        }
      }
    }
  }

  return { ok: true, threadsChecked: threads.length, newInbound, enqueued };
}
