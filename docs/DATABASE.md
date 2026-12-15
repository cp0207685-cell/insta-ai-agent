# Database

PostgreSQL schema is defined in `backend/migrations/001_init.sql`.

## Tables
- `admins` - dashboard admin users
- `instagram_accounts` - connected Meta/Instagram professional accounts (encrypted token)
- `instagram_users` - Instagram senders
- `conversations` - per-user conversation state/mode/window/status
- `conversation_modes` - manual/AI mode control and auto-resume timer state
- `messages` - inbound/outbound/internal draft messages + Meta status/errors
- `priority_users` - VIP/HIGH/NORMAL rules and internal notes
- `ai_settings` - global AI settings/personality (singleton row id=1)
- `user_memory` - short/long-term memory per Instagram user
- `webhook_events` - raw webhook event log + dedupe/signature status
- `scheduled_jobs` - persistent DB-backed queue and delayed jobs (auto-resume)
- `activity_logs` - audit log
- `system_settings` - key/value settings and lightweight locks

## Key behaviors supported by schema
- **Webhook dedupe**: `webhook_events.external_event_key` unique index
- **Message idempotency**: `messages.ig_message_id` unique partial index
- **Queue retries/backoff**: `scheduled_jobs.status/attempts/run_at/last_error`
- **Per-conversation lock**: lightweight lock stored in `system_settings` (`lock:conversation:*`)
- **Auto-resume persistence**: `conversation_modes.next_resume_at` + `scheduled_jobs` `auto_resume_conversation`
- **Manual takeover audit**: `activity_logs` + `conversation_modes.last_admin_activity_at`

## Migrations
Run:
```bash
cd backend
npm run migrate
```
Migration runner tracks applied files in `schema_migrations`.
