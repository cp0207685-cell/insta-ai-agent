# Meta / Instagram Setup (Official API)

This project uses the official Meta Graph API / Instagram Messaging webhooks. It does **not** use scraping, browser automation, or unofficial Instagram endpoints.

## 1. Prerequisites
- Instagram Professional account (Business/Creator) connected to a Facebook Page.
- Meta Developer app.
- HTTPS public URL for webhooks/OAuth callback (for production).

## 2. Configure Meta App
In Meta App Dashboard:
1. Add required products (Instagram / Messenger-related Instagram messaging setup as applicable to your app type).
2. Configure OAuth redirect URI:
   - `https://YOUR_DOMAIN/api/meta/oauth/callback`
3. Configure Webhooks:
   - Callback URL: `https://YOUR_DOMAIN/api/meta/webhook`
   - Verify token: same as `META_VERIFY_TOKEN` in backend `.env`
4. Subscribe to Instagram messaging-related webhook fields/events available to your app.

## 3. Permissions / scopes
The code requests scopes from `META_REQUIRED_SCOPES` (env). Typical scopes used:
- `instagram_basic`
- `instagram_manage_messages`
- `pages_manage_metadata`
- `pages_read_engagement`
- `business_management`

Actual required permissions can vary by app type/review status. Follow current Meta docs and App Review requirements.

## 4. Environment variables
Set in `backend/.env`:
```env
META_APP_ID=...
META_APP_SECRET=...
META_VERIFY_TOKEN=...
META_GRAPH_API_VERSION=v21.0
META_OAUTH_REDIRECT_URI=https://YOUR_DOMAIN/api/meta/oauth/callback
META_REQUIRED_SCOPES=instagram_basic,instagram_manage_messages,pages_manage_metadata,pages_read_engagement,business_management
TOKEN_ENCRYPTION_KEY=...
```

## 5. Connect account from dashboard
- Go to **API Connections** -> **Connect Instagram Account**
- Complete OAuth
- The backend stores the connected IG account and encrypted access token

## 6. Webhook behavior implemented
- `GET /api/meta/webhook`: verification challenge (`hub.mode`, `hub.verify_token`, `hub.challenge`)
- `POST /api/meta/webhook`: verifies `X-Hub-Signature-256` using app secret, stores event, dedupes, enqueues processing
- Incoming messaging events are normalized and saved
- Echoes are ignored
- Inaccessible/restricted content is marked as pending (not silently dropped)

## 7. Messaging constraints (important)
- Replies are sent using official Graph API (`/{ig-user-id}/messages`).
- The system enforces the standard 24-hour messaging window check for normal responses.
- "Human Agent" tag is not assumed; only use where your app has permission and conversation qualifies.
- Message-request acceptance/move-to-primary behavior depends on Meta API capabilities/permissions; unsupported cases are shown as pending with reason.

## 8. Testing checklist (live)
- Send DM from a test Instagram account to connected professional account.
- Confirm webhook event appears in dashboard Webhook Events.
- Confirm conversation/message appears in Live Chats.
- Confirm AI response is generated and sent (if AI mode active and within window).
- Confirm manual takeover pauses AI and auto-resume works after configured minutes.
