# Render par deploy (Step-by-step)

## Sabse aasaan tarika (Blueprint)
1. Is project ko GitHub par push karo (neeche commands hain).
2. https://dashboard.render.com/ open karo.
3. **New +** -> **Blueprint** choose karo.
4. Apna GitHub repo connect/select karo.
5. Render `render.yaml` detect karega aur ye create karega:
   - Web Service: `insta-ai-agent`
   - PostgreSQL: `insta-ai-db`
6. Deploy ke time jo env vars `sync: false` hain unko Render dashboard me fill karo:
   - `META_APP_ID`
   - `META_APP_SECRET`
   - `META_OAUTH_REDIRECT_URI` = `https://<your-render-url>/api/meta/oauth/callback`
   - `OPENAI_API_KEY`
7. Deploy complete hone do. Health check: `https://<your-render-url>/api/health`
8. App open karo: `https://<your-render-url>/`
9. Default admin login (first boot par auto-create hota hai):
   - Email: `admin@local.test`
   - Password: `Admin@123456`
   **Login ke baad turant password change karo.**

## Agar Blueprint nahi use karna
- New + -> PostgreSQL banao, uska Internal/External Database URL copy karo.
- New + -> Web Service (Node) banao, same repo connect karo.
- Build Command:
  `cd frontend && npm install --include=dev && npm run build && cd ../backend && npm install --omit=dev`
- Start Command:
  `cd backend && npm start`
- Env vars set karo (Render dashboard):
  - `NODE_ENV=production`
  - `COOKIE_SECURE=true`
  - `DATABASE_URL=<render postgres url>`
  - `APP_BASE_URL=https://<your-render-url>`
  - `FRONTEND_URL=https://<your-render-url>`
  - `JWT_SECRET=<long random>`
  - `TOKEN_ENCRYPTION_KEY=<long random 32+ chars>`
  - `META_VERIFY_TOKEN=<random>`
  - `META_APP_ID`, `META_APP_SECRET`, `META_OAUTH_REDIRECT_URI`
  - `OPENAI_API_KEY`

## GitHub push commands (is folder me run karo)
```powershell
git init
git add .
git commit -m "Prepare app for Render deployment"
git branch -M main
git remote add origin https://github.com/<YOUR-USERNAME>/<YOUR-REPO>.git
git push -u origin main
```

## Meta webhook (deploy ke baad)
- Callback URL: `https://<your-render-url>/api/meta/webhook`
- Verify token: Render env `META_VERIFY_TOKEN` wala value.
- Meta ke required steps `docs/META_SETUP.md` me hain.

## Notes
- Backend startup par DB migrations auto-run hote hain.
- Frontend, backend se hi serve hota hai (same Render web service).
- Free Render service idle hone par sleep ho sakti hai; pehli request slow ho sakti hai.

