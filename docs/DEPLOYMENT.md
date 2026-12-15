# Deployment Guide (Bothosting / VPS-style)

## Overview
Deploy as:
- Node.js backend (Express + Socket.IO + worker)
- PostgreSQL database
- React frontend static build (served by backend or separate static host)

## 1. Build frontend
```bash
cd frontend
npm install
npm run build
```
This creates `frontend/dist`.

## 2. Configure backend
```bash
cd backend
cp .env.example .env
npm install
npm run migrate
```
Set production env vars:
- `NODE_ENV=production`
- `COOKIE_SECURE=true` (HTTPS required)
- `APP_BASE_URL=https://your-domain`
- `FRONTEND_URL=https://your-domain` (or frontend origin)
- strong `JWT_SECRET` and `TOKEN_ENCRYPTION_KEY`
- real Meta/OpenAI/Postgres credentials

## 3. Run backend
```bash
cd backend
npm start
```
The backend also serves `frontend/dist` automatically when present.

## 4. Worker
The server starts an in-process worker. For higher reliability you can run a separate worker process:
```bash
cd backend
npm run worker
```
(If running separately, you may disable in-process worker by code change/env flag; current default starts in-process for simple deployment.)

## 5. Bothosting notes
- Use a Node.js app service.
- Add PostgreSQL addon/service and set `DATABASE_URL`.
- Set all env vars in Bothosting dashboard.
- Expose port from `PORT` env.
- Ensure HTTPS domain is configured (required for secure cookies and Meta webhooks).
- Configure Meta webhook callback to `https://your-domain/api/meta/webhook`.

## 6. Health check
`GET /api/health` returns DB/app status.

## 7. Backups
- Schedule PostgreSQL backups (daily minimum).
- Back up `.env`/secrets securely.
- Keep migration history (`schema_migrations`).

## 8. Post-deploy validation
- Login works
- Meta webhook verification succeeds
- Webhook events stored
- Test DM creates conversation and AI reply (with real creds)
- Manual takeover and auto-resume timer work
- Emergency stop blocks sends
