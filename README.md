# Instagram AI Agent (AIVA)

Production-oriented Instagram AI autonomous chatbot system built with **Node.js/Express + React/Vite + PostgreSQL + Socket.IO + OpenAI + Meta Instagram Messaging API**.

It includes:
- Official Meta webhook ingestion (`GET/POST /api/meta/webhook`)
- Persistent DB-backed queue for reliable processing/retries
- AI auto-replies with conversation memory and VIP/priority rules
- Manual takeover mode with automatic AI resume (15–20 min, default 20)
- AI Generation Mode for admin drafts (private draft -> AI-generated final message -> send via Meta API)
- Dark real-time admin dashboard

## What was actually tested in this environment
- Backend syntax checks (`node --check`) on core backend files: **passed**
- Frontend production build (`npm run build`): **passed**
- Webhook payload parsing + messaging-window logic (Node smoke test): **passed**
- Meta signature verification + token encryption/decryption (Node smoke test): **passed**
- Server boot: **fails without PostgreSQL** (expected in this environment; no Postgres installed/running). Error is a DB connection refusal.

## What is NOT end-to-end tested (requires real credentials/services)
- Live Meta webhook delivery from Instagram
- Live Meta OAuth connect and token exchange
- Live Instagram message sending (Graph API)
- Live OpenAI response generation
- Full incoming-message -> AI-response workflow on a real Instagram account

The integration code is implemented; you must configure Meta/OpenAI/PostgreSQL and run the app to complete live testing.

## Project structure
See requested structure under `backend/`, `frontend/`, `docs/`.

## Quick start (local)
1. Install PostgreSQL and create DB `instagram_ai_agent`.
2. Configure backend env:
   ```bash
   cd backend
   cp .env.example .env
   # edit .env (DATABASE_URL, JWT_SECRET, META_*, OPENAI_API_KEY, TOKEN_ENCRYPTION_KEY)
   npm install
   npm run migrate
   npm run dev
   ```
3. In another terminal run worker (optional; server also starts worker in-process):
   ```bash
   cd backend
   npm run worker
   ```
4. Start frontend:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
5. Open `http://localhost:5173` and login with seeded admin:
   - `admin@local.test`
   - `Admin@123456`

Change the default admin credentials immediately (seed happens only when no admin exists; update in DB or create your own admin).

## Key workflows
- **Incoming IG message**: Meta webhook -> signature verified -> event stored/deduped -> queued -> conversation/message saved -> AI reply generated (if eligible) -> sent via Meta API -> stored + dashboard updated.
- **Manual takeover**: admin sends/takes over -> conversation enters `MANUAL_MODE` -> 20-min timer scheduled in DB -> auto-resume job reactivates AI when inactive.
- **AI Generation Mode (default)**: admin types private draft instruction -> AI generates final message -> dashboard shows "AI is writing..." and animated preview -> final message sent via Meta API -> only final message is stored as sent.

## Important Meta limitation
This system uses only official Meta APIs. It cannot force-accept/move Instagram message requests in ways Meta does not support. Restricted/inaccessible requests are stored and shown as `PENDING` with reason.

## Docs
- `docs/INSTALLATION.md`
- `docs/META_SETUP.md`
- `docs/DEPLOYMENT.md`
- `docs/DATABASE.md`
