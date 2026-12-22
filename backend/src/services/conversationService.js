import { query, withTransaction } from '../config/db.js';
import { clampMinutes } from './settingsService.js';

export async function upsertConnectedInstagramAccount({
  igUserId,
  pageId = null,
  username = null,
  name = null,
  accessTokenEncrypted,
  tokenExpiresAt = null,
  connectedByAdminId = null,
  metadata = {},
}) {
  const idStr = String(igUserId);
  const existing = await query('SELECT id FROM instagram_accounts WHERE ig_user_id=$1', [idStr]);
  if (existing.rows[0]) {
    const res = await query(
      `UPDATE instagram_accounts
       SET page_id=COALESCE($2, page_id), username=COALESCE($3, username), name=COALESCE($4, name),
           access_token_encrypted=$5, token_expires_at=COALESCE($6, token_expires_at), is_active=TRUE,
           metadata=$7, updated_at=NOW()
       WHERE ig_user_id=$1
       RETURNING *`,
      [idStr, pageId, username, name, accessTokenEncrypted, tokenExpiresAt, JSON.stringify(metadata)]
    );
    return res.rows[0];
  }
  const res = await query(
    `INSERT INTO instagram_accounts (ig_user_id, page_id, username, name, access_token_encrypted, token_expires_at, is_active, connected_by_admin_id, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,TRUE,$7,$8)
     RETURNING *`,
    [idStr, pageId, username, name, accessTokenEncrypted, tokenExpiresAt, connectedByAdminId, JSON.stringify(metadata)]
  );
  return res.rows[0];
}

export async function getActiveInstagramAccount() {
  const res = await query(`SELECT * FROM instagram_accounts WHERE is_active=TRUE ORDER BY updated_at DESC LIMIT 1`);
  return res.rows[0] || null;
}

export async function upsertInstagramUser({ igSenderId, username = null, name = null, profilePicUrl = null }) {
  const res = await query(
    `INSERT INTO instagram_users (ig_sender_id, username, name, profile_pic_url, last_seen_at)
     VALUES ($1,$2,$3,$4,NOW())
     ON CONFLICT (ig_sender_id) DO UPDATE
     SET username=COALESCE(EXCLUDED.username, instagram_users.username),
         name=COALESCE(EXCLUDED.name, instagram_users.name),
         profile_pic_url=COALESCE(EXCLUDED.profile_pic_url, instagram_users.profile_pic_url),
         last_seen_at=NOW(),
         updated_at=NOW()
     RETURNING *`,
    [String(igSenderId), username, name, profilePicUrl]
  );
  return res.rows[0];
}

export async function getOrCreateConversation({ instagramAccountId, instagramUserId, windowExpiresAt = null }) {
  const existing = await query(
    `SELECT * FROM conversations WHERE instagram_account_id=$1 AND instagram_user_id=$2`,
    [instagramAccountId, instagramUserId]
  );
  if (existing.rows[0]) {
    const conv = existing.rows[0];
    await query(`INSERT INTO conversation_modes (conversation_id) VALUES ($1) ON CONFLICT (conversation_id) DO NOTHING`, [conv.id]);
    return conv;
  }
  const res = await query(
    `INSERT INTO conversations (instagram_account_id, instagram_user_id, window_expires_at)
     VALUES ($1,$2,$3) RETURNING *`,
    [instagramAccountId, instagramUserId, windowExpiresAt]
  );
  const conv = res.rows[0];
  await query(`INSERT INTO conversation_modes (conversation_id) VALUES ($1) ON CONFLICT (conversation_id) DO NOTHING`, [conv.id]);
  return conv;
}

export async function getConversationById(id) {
  const res = await query(
    `SELECT c.*, u.ig_sender_id, u.username AS ig_username, u.name AS ig_name, u.profile_pic_url,
            pu.vip_status, pu.priority_level AS vip_priority_level, pu.special_ai_instructions, pu.internal_notes
     FROM conversations c
     JOIN instagram_users u ON u.id = c.instagram_user_id
     LEFT JOIN priority_users pu ON pu.instagram_user_id = u.id
     WHERE c.id=$1`,
    [id]
  );
  return res.rows[0] || null;
}

export async function listConversations({ status, search, limit = 50 } = {}) {
  const params = [];
  const where = [];
  if (status) { params.push(status); where.push(`c.status = $${params.length}`); }
  if (search) { params.push(`%${search}%`); where.push(`(u.username ILIKE $${params.length} OR u.name ILIKE $${params.length} OR u.ig_sender_id ILIKE $${params.length} OR c.last_message_preview ILIKE $${params.length})`); }
  params.push(limit);
  const res = await query(
    `SELECT c.*, u.ig_sender_id, u.username AS ig_username, u.name AS ig_name, u.profile_pic_url,
            pu.vip_status, pu.priority_level AS vip_priority_level
     FROM conversations c
     JOIN instagram_users u ON u.id = c.instagram_user_id
     LEFT JOIN priority_users pu ON pu.instagram_user_id = u.id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY c.last_message_at DESC NULLS LAST, c.created_at DESC
     LIMIT $${params.length}`,
    params
  );
  return res.rows;
}

export async function getConversationMessages(conversationId, limit = 100) {
  const res = await query(
    `SELECT * FROM messages WHERE conversation_id=$1 ORDER BY created_at ASC LIMIT $2`,
    [conversationId, limit]
  );
  return res.rows;
}

export async function setConversationMode(conversationId, { mode, autoResumeEnabled, manualTakeoverPermanent, resumeAfterMinutes, updatedByAdminId = null, reason = null }) {
  const minutes = clampMinutes(resumeAfterMinutes ?? 20);
  return withTransaction(async (client) => {
    const cRes = await client.query(
      `UPDATE conversations
       SET mode=$2,
           auto_resume_enabled=COALESCE($3, auto_resume_enabled),
           manual_takeover_permanent=COALESCE($4, manual_takeover_permanent),
           updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [conversationId, mode, autoResumeEnabled, manualTakeoverPermanent]
    );
    const modeRes = await client.query(
      `INSERT INTO conversation_modes (conversation_id, mode, auto_resume_enabled, manual_takeover_permanent, resume_after_minutes, updated_by_admin_id, reason, next_resume_at, last_admin_activity_at)
       VALUES ($1,$2,COALESCE($3, TRUE),COALESCE($4,FALSE),$5,$6,$7,NULL, CASE WHEN $2='MANUAL_MODE' THEN NOW() ELSE NULL END)
       ON CONFLICT (conversation_id) DO UPDATE SET
         mode=EXCLUDED.mode,
         auto_resume_enabled=COALESCE(EXCLUDED.auto_resume_enabled, conversation_modes.auto_resume_enabled),
         manual_takeover_permanent=COALESCE(EXCLUDED.manual_takeover_permanent, conversation_modes.manual_takeover_permanent),
         resume_after_minutes=EXCLUDED.resume_after_minutes,
         updated_by_admin_id=EXCLUDED.updated_by_admin_id,
         reason=EXCLUDED.reason,
         next_resume_at=CASE WHEN EXCLUDED.mode='MANUAL_MODE' THEN conversation_modes.next_resume_at ELSE NULL END,
         last_admin_activity_at=CASE WHEN EXCLUDED.mode='MANUAL_MODE' THEN NOW() ELSE conversation_modes.last_admin_activity_at END,
         updated_at=NOW()
       RETURNING *`,
      [conversationId, mode, autoResumeEnabled, manualTakeoverPermanent, minutes, updatedByAdminId, reason]
    );
    return { conversation: cRes.rows[0], mode: modeRes.rows[0] };
  });
}

export async function markManualActivity(conversationId, { adminId = null, autoResumeMinutes = 20, permanent = false }) {
  const minutes = clampMinutes(autoResumeMinutes);
  const nextResumeAt = permanent ? null : new Date(Date.now() + minutes * 60 * 1000);
  return withTransaction(async (client) => {
    await client.query(
      `UPDATE conversations
       SET mode='MANUAL_MODE', last_admin_activity_at=NOW(), auto_resume_enabled = CASE WHEN $2::boolean THEN FALSE ELSE auto_resume_enabled END,
           manual_takeover_permanent=$2, updated_at=NOW()
       WHERE id=$1`,
      [conversationId, permanent]
    );
    const modeRes = await client.query(
      `INSERT INTO conversation_modes (conversation_id, mode, auto_resume_enabled, manual_takeover_permanent, resume_after_minutes, next_resume_at, last_admin_activity_at, updated_by_admin_id)
       VALUES ($1,'MANUAL_MODE', $2, $3, $4, $5, NOW(), $6)
       ON CONFLICT (conversation_id) DO UPDATE SET
         mode='MANUAL_MODE',
         auto_resume_enabled=EXCLUDED.auto_resume_enabled,
         manual_takeover_permanent=EXCLUDED.manual_takeover_permanent,
         resume_after_minutes=EXCLUDED.resume_after_minutes,
         next_resume_at=EXCLUDED.next_resume_at,
         last_admin_activity_at=NOW(),
         updated_by_admin_id=EXCLUDED.updated_by_admin_id,
         updated_at=NOW()
       RETURNING *`,
      [conversationId, !permanent, permanent, minutes, nextResumeAt, adminId]
    );
    return { nextResumeAt, mode: modeRes.rows[0] };
  });
}

export async function getModeRow(conversationId) {
  const res = await query(`SELECT * FROM conversation_modes WHERE conversation_id=$1`, [conversationId]);
  return res.rows[0] || null;
}

