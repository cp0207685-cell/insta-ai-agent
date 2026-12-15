# Installation Guide

## Prerequisites
- Node.js 20+ (tested with Node available in environment)
- PostgreSQL 14+
- A Meta app with Instagram Messaging permissions (for live integration)
- OpenAI API key (for AI replies)

## 1. Backend setup
```bash
cd backend
cp .env.example .env
npm install
```

Edit `.env`:
- `DATABASE_URL` - PostgreSQL connection string
- `JWT_SECRET` - long random secret
- `TOKEN_ENCRYPTION_KEY` - 32+ char secret for encrypting Meta tokens at rest
- `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`
- `META_OAUTH_REDIRECT_URI` - must match Meta app setting (e.g. `https://your-domain/api/meta/oauth/callback`)
- `OPENAI_API_KEY`
- `FRONTEND_URL` / `APP_BASE_URL`

## 2. Database migration
```bash
cd backend
npm run migrate
```
This creates tables and inserts default `ai_settings` row.

## 3. Start backend
```bash
cd backend
npm run dev
```
The server starts API + Socket.IO and also starts the DB-backed worker in-process.

For separate worker process (recommended in production):
```bash
cd backend
npm run worker
```

## 4. Start frontend
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

## 5. Login
Default seeded admin (created only when admins table is empty):
- Email: `admin@local.test`
- Password: `Admin@123456`

Change immediately.

## 6. Connect Meta account
1. Configure Meta app env vars.
2. In dashboard -> API Connections -> "Connect Instagram Account".
3. Complete OAuth.
4. Ensure webhook is configured to point to `https://your-domain/api/meta/webhook`.

## 7. Smoke tests (without live Meta/OpenAI)
- `node --check` on backend files.
- `npm run build` in frontend.
- Webhook parsing/signature logic tests (see README notes).

## Troubleshooting
- **Boot fails with DB error**: verify PostgreSQL is running and `DATABASE_URL` is correct.
- **Webhook verification fails**: verify `META_VERIFY_TOKEN` matches Meta dashboard.
- **Invalid signature**: verify `META_APP_SECRET` and that reverse proxy preserves raw body.
- **AI errors**: verify `OPENAI_API_KEY` and model access.
- **Cannot send message**: check 24-hour messaging window, Meta permissions, and connected account token.
