import express from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { requireAdmin } from '../middleware/auth.js';
import { query } from '../config/db.js';
import { listConversations, getConversationById, getConversationMessages, markManualActivity, setConversationMode, getModeRow } from '../services/conversationService.js';
import { getAISettings } from '../services/settingsService.js';
import { scheduleAutoResume, cancelPendingAutoResume, enqueueJob } from '../services/queueService.js';
import { emit } from '../services/realtime.js';
import { logActivity, markConversationRead } from '../services/inboxService.js';
import { generateReplyFromAdminDraft } from '../services/aiService.js';
import { sendInstagramMessage, sendSenderAction, isWithinMessagingWindow } from '../services/metaService.js';
import { decryptText } from '../utils/crypto.js';

const router = express.Router();
router.use(requireAdmin);

router.get('/', asyncHandler(async (req, res) => {
  const { status, search, limit } = req.query;
  const rows = await listConversations({ status: status || undefined, search: search || undefined, limit: Math.min(200, Number(limit) || 50) });
  res.json({ conversations: rows });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const convo = await getConversationById(req.params.id);
  if (!convo) return res.status(404).json({ error: 'Conversation not found' });
  const mode = await getModeRow(convo.id);
  res.json({ conversation: convo, mode });
}));

router.get('/:id/messages', asyncHandler(async (req, res) => {
  const convo = await getConversationById(req.params.id);
  if (!convo) return res.status(404).json({ error: 'Conversation not found' });
  const messages = await getConversationMessages(convo.id, Math.min(500, Number(req.query.limit) || 200));
  res.json({ messages });
}));

router.post('/:id/read', asyncHandler(async (req, res) => {
  await markConversationRead(req.params.id);
  emit('conversation:updated', { conversationId: req.params.id });
  res.json({ ok: true });
}));

router.post('/:id/mode', asyncHandler(async (req, res) => {
  const schema = z.object({
    mode: z.enum(['AI_ACTIVE', 'MANUAL_MODE', 'PAUSED', 'DISABLED']),
    autoResumeEnabled: z.boolean().optional(),
    manualTakeoverPermanent: z.boolean().optional(),
    resumeAfterMinutes: z.number().int().min(15).max(20).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid mode payload', details: parsed.error.flatten() });
  const settings = await getAISettings();
  const result = await setConversationMode(req.params.id, {
    mode: parsed.data.mode,
    autoResumeEnabled: parsed.data.autoResumeEnabled,
    manualTakeoverPermanent: parsed.data.manualTakeoverPermanent,
    resumeAfterMinutes: parsed.data.resumeAfterMinutes ?? settings.auto_resume_minutes,
    updatedByAdminId: req.admin.id,
    reason: 'manual_mode_change',
  });
  if (parsed.data.mode === 'MANUAL_MODE' && !parsed.data.manualTakeoverPermanent) {
    const runAt = new Date(Date.now() + (parsed.data.resumeAfterMinutes ?? settings.auto_resume_minutes) * 60 * 1000);
    await query(`UPDATE conversation_modes SET next_resume_at=$2, last_admin_activity_at=NOW() WHERE conversation_id=$1`, [req.params.id, runAt]);
    await scheduleAutoResume(req.params.id, runAt);
  } else {
    await cancelPendingAutoResume(req.params.id);
    await query(`UPDATE conversation_modes SET next_resume_at=NULL WHERE conversation_id=$1`, [req.params.id]);
  }
  await logActivity('admin', req.admin.id, 'conversation_mode_changed', 'conversation', req.params.id, parsed.data);
  emit('conversation:updated', { conversationId: req.params.id });
  res.json(result);
}));

router.post('/:id/resume-ai', asyncHandler(async (req, res) => {
  await cancelPendingAutoResume(req.params.id);
  const result = await setConversationMode(req.params.id, {
    mode: 'AI_ACTIVE',
    autoResumeEnabled: true,
    manualTakeoverPermanent: false,
    resumeAfterMinutes: (await getAISettings()).auto_resume_minutes,
    updatedByAdminId: req.admin.id,
    reason: 'manual_resume',
  });
  await logActivity('admin', req.admin.id, 'conversation_ai_resumed', 'conversation', req.params.id, {});
  emit('conversation:updated', { conversationId: req.params.id });
  res.json(result);
}));

router.post('/:id/takeover', asyncHandler(async (req, res) => {
  const schema = z.object({ permanent: z.boolean().optional() });
  const parsed = schema.safeParse(req.body || {});
  const settings = await getAISettings();
  const permanent = Boolean(parsed.success ? parsed.data.permanent : false);
  const result = await markManualActivity(req.params.id, { adminId: req.admin.id, autoResumeMinutes: settings.auto_resume_minutes, permanent });
  if (!permanent && result.nextResumeAt) {
    await scheduleAutoResume(req.params.id, result.nextResumeAt);
  } else {
    await cancelPendingAutoResume(req.params.id);
  }
  await logActivity('admin', req.admin.id, 'manual_takeover', 'conversation', req.params.id, { permanent });
  emit('conversation:updated', { conversationId: req.params.id });
  res.json(result);
}));

// DIRECT MESSAGE MODE - sends exact admin text
router.post('/:id/manual-send', asyncHandler(async (req, res) => {
  const schema = z.object({ text: z.string().min(1).max(2000), permanent: z.boolean().optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid message', details: parsed.error.flatten() });
  const result = await sendDirectAdminMessage({ conversationId: req.params.id, adminId: req.admin.id, text: parsed.data.text, permanent: Boolean(parsed.data.permanent) });
  res.json(result);
}));

// AI GENERATION MODE - admin draft becomes AI-generated final message, then sent
router.post('/:id/compose', asyncHandler(async (req, res) => {
  const schema = z.object({
    draftText: z.string().min(1).max(4000),
    permanent: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid draft', details: parsed.error.flatten() });
  const result = await composeAndSendAiGeneratedMessage({
    conversationId: req.params.id,
    adminId: req.admin.id,
    draftText: parsed.data.draftText,
    permanent: Boolean(parsed.data.permanent),
  });
  res.json(result);
}));

async function getAccountAndToken(conversation) {
  const account = (await query('SELECT * FROM instagram_accounts WHERE id=$1', [conversation.instagram_account_id])).rows[0];
  if (!account) throw Object.assign(new Error('Connected Instagram account not found'), { status: 400 });
  const token = account.access_token_encrypted ? decryptText(account.access_token_encrypted) : null;
  if (!token) throw Object.assign(new Error('Instagram access token is not configured'), { status: 400 });
  return { account, token };
}

async function sendDirectAdminMessage({ conversationId, adminId, text, permanent }) {
  const conversation = await getConversationById(conversationId);
  if (!conversation) throw Object.assign(new Error('Conversation not found'), { status: 404 });
  const settings = await getAISettings();
  if (!isWithinMessagingWindow(conversation.last_inbound_at)) {
    throw Object.assign(new Error('Cannot send: outside 24-hour messaging window. Wait for user to message or use an approved message tag if applicable.'), { status: 400 });
  }
  const { account, token } = await getAccountAndToken(conversation);

  // Save as pending outbound admin message (exact text)
  const msgRes = await query(
    `INSERT INTO messages (conversation_id, direction, sender_type, message_type, content_text, generated_by_ai, generation_mode, status)
     VALUES ($1,'outbound','admin','text',$2,FALSE,'DIRECT','sending') RETURNING *`,
    [conversationId, text]
  );
  const msg = msgRes.rows[0];

  // Manual takeover + timer reset
  const modeResult = await markManualActivity(conversationId, { adminId, autoResumeMinutes: settings.auto_resume_minutes, permanent });
  if (!permanent && modeResult.nextResumeAt) await scheduleAutoResume(conversationId, modeResult.nextResumeAt);
  else await cancelPendingAutoResume(conversationId);

  emit('conversation:updated', { conversationId });
  emit('message:new', { conversationId, message: msg });

  try {
    const sendResult = await sendInstagramMessage({ igUserId: account.ig_user_id, recipientId: conversation.ig_sender_id, text, accessToken: token, messagingType: 'RESPONSE' });
    await query(`UPDATE messages SET status='sent', meta_status='sent', ig_message_id=$2, sent_at=NOW() WHERE id=$1`, [msg.id, sendResult?.message_id || null]);
    await query(`UPDATE conversations SET last_message_at=NOW(), last_outbound_at=NOW(), last_message_preview=$2, last_message_direction='outbound', updated_at=NOW(), last_error=NULL WHERE id=$1`, [conversationId, text.slice(0, 200)]);
    await logActivity('admin', adminId, 'admin_direct_message_sent', 'conversation', conversationId, { messageId: msg.id, metaMessageId: sendResult?.message_id || null });
    const sent = (await query('SELECT * FROM messages WHERE id=$1', [msg.id])).rows[0];
    emit('message:new', { conversationId, message: sent });
    emit('conversation:updated', { conversationId });
    return { ok: true, message: sent, mode: modeResult.mode, nextResumeAt: modeResult.nextResumeAt };
  } catch (err) {
    await query(`UPDATE messages SET status='failed', meta_error=$2 WHERE id=$1`, [msg.id, String(err.message).slice(0, 1000)]);
    await query(`UPDATE conversations SET last_error=$2, updated_at=NOW() WHERE id=$1`, [conversationId, String(err.message).slice(0, 1000)]);
    await logActivity('admin', adminId, 'admin_direct_message_failed', 'conversation', conversationId, { error: err.message }, 'error');
    emit('conversation:updated', { conversationId });
    throw err;
  }
}

async function composeAndSendAiGeneratedMessage({ conversationId, adminId, draftText, permanent }) {
  const conversation = await getConversationById(conversationId);
  if (!conversation) throw Object.assign(new Error('Conversation not found'), { status: 404 });
  const settings = await getAISettings();
  if (!isWithinMessagingWindow(conversation.last_inbound_at)) {
    throw Object.assign(new Error('Cannot send: outside 24-hour messaging window. Wait for user to message or use an approved message tag if applicable.'), { status: 400 });
  }
  const { account, token } = await getAccountAndToken(conversation);

  // Save private draft instruction (never sent to Instagram)
  const draftRes = await query(
    `INSERT INTO messages (conversation_id, direction, sender_type, message_type, content_text, ai_draft_input, generated_by_ai, generation_mode, status)
     VALUES ($1,'internal','admin','draft','[ADMIN DRAFT INSTRUCTION]',$2,FALSE,'AI_GENERATION','draft_saved') RETURNING *`,
    [conversationId, draftText]
  );
  const draftMsg = draftRes.rows[0];

  // Manual takeover + timer reset (admin is active)
  const modeResult = await markManualActivity(conversationId, { adminId, autoResumeMinutes: settings.auto_resume_minutes, permanent });
  if (!permanent && modeResult.nextResumeAt) await scheduleAutoResume(conversationId, modeResult.nextResumeAt);
  else await cancelPendingAutoResume(conversationId);

  await logActivity('admin', adminId, 'admin_ai_draft_saved', 'conversation', conversationId, { draftMessageId: draftMsg.id });
  emit('compose:status', { conversationId, state: 'generating', draftMessageId: draftMsg.id, message: 'AI is reading your instruction...' });
  emit('conversation:updated', { conversationId });

  // Generate final message
  let ai;
  try {
    emit('compose:status', { conversationId, state: 'generating', draftMessageId: draftMsg.id, message: 'AI is writing...' });
    ai = await generateReplyFromAdminDraft({ conversation, draftText });
  } catch (err) {
    await query(`UPDATE messages SET status='generation_failed', meta_error=$2 WHERE id=$1`, [draftMsg.id, String(err.message).slice(0, 1000)]);
    await logActivity('admin', adminId, 'admin_ai_generation_failed', 'conversation', conversationId, { draftMessageId: draftMsg.id, error: err.message }, 'error');
    emit('compose:status', { conversationId, state: 'error', draftMessageId: draftMsg.id, message: err.message });
    throw err;
  }

  // Emit the full generated text for UI typing animation (frontend animates locally; do not fake sending chars to IG)
  emit('compose:generated', { conversationId, draftMessageId: draftMsg.id, text: ai.text, message: 'AI generated the message. Sending...' });

  // Create outbound message (final AI-generated, to be sent)
  const outRes = await query(
    `INSERT INTO messages (conversation_id, direction, sender_type, message_type, content_text, ai_draft_input, generated_by_ai, generation_mode, status)
     VALUES ($1,'outbound','admin_ai','text',$2,$3,TRUE,'AI_GENERATION','sending') RETURNING *`,
    [conversationId, ai.text, draftText]
  );
  const outMsg = outRes.rows[0];

  try {
    // Optional sender action
    if (settings.typing_indicator_enabled) {
      await sendSenderAction({ igUserId: account.ig_user_id, recipientId: conversation.ig_sender_id, senderAction: 'typing_on', accessToken: token });
    }
    const sendResult = await sendInstagramMessage({ igUserId: account.ig_user_id, recipientId: conversation.ig_sender_id, text: ai.text, accessToken: token, messagingType: 'RESPONSE' });
    await query(`UPDATE messages SET status='sent', meta_status='sent', ig_message_id=$2, sent_at=NOW() WHERE id=$1`, [outMsg.id, sendResult?.message_id || null]);
    await query(`UPDATE messages SET status='draft_used' WHERE id=$1`, [draftMsg.id]);
    await query(`UPDATE conversations SET last_message_at=NOW(), last_outbound_at=NOW(), last_message_preview=$2, last_message_direction='outbound', updated_at=NOW(), last_error=NULL WHERE id=$1`, [conversationId, ai.text.slice(0, 200)]);
    await logActivity('admin', adminId, 'admin_ai_generated_message_sent', 'conversation', conversationId, {
      draftMessageId: draftMsg.id,
      outboundMessageId: outMsg.id,
      metaMessageId: sendResult?.message_id || null,
    });
    const sent = (await query('SELECT * FROM messages WHERE id=$1', [outMsg.id])).rows[0];
    emit('compose:status', { conversationId, state: 'sent', draftMessageId: draftMsg.id, outboundMessageId: outMsg.id, message: 'Message sent to Instagram.' });
    emit('message:new', { conversationId, message: sent });
    emit('conversation:updated', { conversationId });
    return { ok: true, draft: draftMsg, message: sent, generatedText: ai.text, nextResumeAt: modeResult.nextResumeAt };
  } catch (err) {
    await query(`UPDATE messages SET status='failed', meta_error=$2 WHERE id=$1`, [outMsg.id, String(err.message).slice(0, 1000)]);
    await query(`UPDATE conversations SET last_error=$2, updated_at=NOW() WHERE id=$1`, [conversationId, String(err.message).slice(0, 1000)]);
    await logActivity('admin', adminId, 'admin_ai_generated_message_failed', 'conversation', conversationId, { draftMessageId: draftMsg.id, error: err.message }, 'error');
    emit('compose:status', { conversationId, state: 'error', draftMessageId: draftMsg.id, message: err.message });
    emit('conversation:updated', { conversationId });
    throw err;
  }
}

export default router;
