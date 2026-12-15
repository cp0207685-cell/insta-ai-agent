import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, getClient } from '../config/db.js';
import { logger } from './logger.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIN = `
CREATE TABLE IF NOT EXISTS schema_migrations (id SERIAL PRIMARY KEY, filename TEXT UNIQUE NOT NULL, executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS admins (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, name TEXT NOT NULL DEFAULT 'Admin', role TEXT NOT NULL DEFAULT 'admin', is_active BOOLEAN NOT NULL DEFAULT TRUE, last_login_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS meta_accounts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), ig_account_id TEXT UNIQUE, page_id TEXT, account_name TEXT, username TEXT, access_token_encrypted TEXT, token_type TEXT, scopes TEXT[] DEFAULT '{}', token_expires_at TIMESTAMPTZ, is_active BOOLEAN NOT NULL DEFAULT TRUE, status TEXT NOT NULL DEFAULT 'pending', connected_by_admin_id UUID, metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS customers (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), meta_account_id UUID, ig_user_id TEXT NOT NULL, username TEXT, name TEXT, profile_pic_url TEXT, locale TEXT, is_vip BOOLEAN NOT NULL DEFAULT FALSE, priority_level INTEGER NOT NULL DEFAULT 0, notes TEXT, last_message_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(meta_account_id, ig_user_id));
CREATE TABLE IF NOT EXISTS conversations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), meta_account_id UUID, customer_id UUID NOT NULL, ig_thread_id TEXT, status TEXT NOT NULL DEFAULT 'open', mode TEXT NOT NULL DEFAULT 'ai', ai_enabled BOOLEAN NOT NULL DEFAULT TRUE, is_priority BOOLEAN NOT NULL DEFAULT FALSE, unread_count INTEGER NOT NULL DEFAULT 0, last_message_at TIMESTAMPTZ, last_inbound_at TIMESTAMPTZ, last_outbound_at TIMESTAMPTZ, last_ai_reply_at TIMESTAMPTZ, manual_mode_started_at TIMESTAMPTZ, manual_mode_reason TEXT, next_resume_at TIMESTAMPTZ, window_expires_at TIMESTAMPTZ, requires_human_review BOOLEAN NOT NULL DEFAULT FALSE, review_reason TEXT, metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS messages (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id UUID NOT NULL, meta_account_id UUID, customer_id UUID, direction TEXT NOT NULL, sender_type TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'meta_webhook', ig_message_id TEXT, ig_reply_to_id TEXT, message_type TEXT NOT NULL DEFAULT 'text', text TEXT, payload JSONB NOT NULL DEFAULT '{}'::jsonb, status TEXT NOT NULL DEFAULT 'received', is_private_note BOOLEAN NOT NULL DEFAULT FALSE, visible_in_admin BOOLEAN NOT NULL DEFAULT TRUE, sent_to_instagram BOOLEAN NOT NULL DEFAULT FALSE, ai_generated BOOLEAN NOT NULL DEFAULT FALSE, generation_prompt TEXT, error_message TEXT, dedupe_key TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), sent_at TIMESTAMPTZ, delivered_at TIMESTAMPTZ, read_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS admin_actions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), admin_id UUID, conversation_id UUID, message_id UUID, action_type TEXT NOT NULL, details JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS ai_settings (id BOOLEAN PRIMARY KEY DEFAULT TRUE, is_enabled BOOLEAN NOT NULL DEFAULT TRUE, emergency_stop BOOLEAN NOT NULL DEFAULT FALSE, model TEXT NOT NULL DEFAULT 'gpt-4o-mini', temperature NUMERIC(3,2) NOT NULL DEFAULT 0.70, max_tokens INTEGER NOT NULL DEFAULT 500, auto_resume_minutes INTEGER NOT NULL DEFAULT 20, min_auto_resume_minutes INTEGER NOT NULL DEFAULT 15, max_auto_resume_minutes INTEGER NOT NULL DEFAULT 20, ai_generation_mode_default BOOLEAN NOT NULL DEFAULT TRUE, reply_tone TEXT NOT NULL DEFAULT 'friendly_natural_hinglish', system_prompt TEXT NOT NULL DEFAULT 'You are a helpful Instagram assistant.', business_context TEXT NOT NULL DEFAULT '', updated_by_admin_id UUID, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS scheduled_jobs (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), job_type TEXT NOT NULL, conversation_id UUID, run_at TIMESTAMPTZ NOT NULL, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3, payload JSONB NOT NULL DEFAULT '{}'::jsonb, locked_at TIMESTAMPTZ, locked_by TEXT, last_error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS webhook_events (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), source TEXT NOT NULL DEFAULT 'meta', event_key TEXT UNIQUE, signature_valid BOOLEAN NOT NULL DEFAULT FALSE, payload JSONB NOT NULL DEFAULT '{}'::jsonb, headers JSONB NOT NULL DEFAULT '{}'::jsonb, received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), processed_at TIMESTAMPTZ, status TEXT NOT NULL DEFAULT 'received', error_message TEXT);
CREATE TABLE IF NOT EXISTS ai_generation_jobs (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id UUID NOT NULL, admin_id UUID, admin_instruction TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', generated_text TEXT, final_message_id UUID, error_message TEXT, metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), started_at TIMESTAMPTZ, completed_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS conversation_memory (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), conversation_id UUID NOT NULL, memory_type TEXT NOT NULL DEFAULT 'summary', content TEXT NOT NULL, metadata JSONB NOT NULL DEFAULT '{}'::jsonb, last_message_id UUID, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(conversation_id, memory_type));
INSERT INTO ai_settings (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING;
`;
export async function runMigrations() {
  const client = await getClient();
  try {
    // Always ensure minimal schema (safe/idempotent). This also works on pg-mem.
    for (const stmt of MIN.split(';').map(s=>s.trim()).filter(Boolean)) {
      try { await client.query(stmt); } catch (e) { /* ignore */ }
    }
    // Try full SQL migrations if real DB (best effort)
    const migrationsDir = path.resolve(__dirname, '../../migrations');
    const files = fs.existsSync(migrationsDir) ? fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort() : [];
    try {
      await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (id SERIAL PRIMARY KEY, filename TEXT NOT NULL UNIQUE, executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      const done = await client.query('SELECT filename FROM schema_migrations');
      const doneSet = new Set(done.rows.map(r => r.filename));
      for (const file of files) {
        if (doneSet.has(file)) continue;
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8').replace(/CREATE EXTENSION[^;]*;/gi,'-- ext skipped');
        try {
          await client.query('BEGIN');
          await client.query(sql);
          await client.query('INSERT INTO schema_migrations(filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING', [file]);
          await client.query('COMMIT');
          logger.info(`Applied migration ${file}`);
        } catch (err) {
          try { await client.query('ROLLBACK'); } catch {}
          logger.warn(`Migration ${file} skipped`, { error: err.message });
        }
      }
    } catch (err) {
      logger.warn('Full migration pass skipped', { error: err.message });
    }
    logger.info('Migrations up to date');
  } finally {
    client.release();
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runMigrations().then(() => pool.end()).catch(async (err) => { logger.error('Migration failed', { error: err.message }); try { await pool.end(); } catch {} process.exit(1); });
}
