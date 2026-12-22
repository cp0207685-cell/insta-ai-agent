import dotenv from 'dotenv';

dotenv.config();

const requiredInProd = ['DATABASE_URL', 'JWT_SECRET', 'META_VERIFY_TOKEN', 'TOKEN_ENCRYPTION_KEY'];

function toInt(value, fallback) {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
}

function toFloat(value, fallback) {
  const n = Number.parseFloat(value ?? '');
  return Number.isFinite(n) ? n : fallback;
}

const appBaseUrl = process.env.APP_BASE_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:4000';
const cleanBaseUrl = appBaseUrl.replace(/\/$/, '');
const frontendUrl = process.env.FRONTEND_URL || (process.env.NODE_ENV === 'production' ? cleanBaseUrl : 'http://localhost:5173');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: toInt(process.env.SERVER_PORT || process.env.PORT, 4000),
  appBaseUrl: cleanBaseUrl,
  frontendUrl,
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/instagram_ai_agent',
  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-jwt-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  adminCookieName: process.env.ADMIN_COOKIE_NAME || 'igai_admin',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  csrfCookieName: process.env.CSRF_COOKIE_NAME || 'igai_csrf',
  meta: {
    appId: process.env.META_APP_ID || '',
    appSecret: process.env.META_APP_SECRET || '',
    verifyToken: process.env.META_VERIFY_TOKEN || 'change-this-verify-token',
    graphApiVersion: process.env.META_GRAPH_API_VERSION || 'v21.0',
    oauthRedirectUri: process.env.META_OAUTH_REDIRECT_URI || `${cleanBaseUrl}/api/meta/oauth/callback`,
    configId: process.env.META_CONFIG_ID || (process.env.META_APP_ID === '1441187157800754' ? '998439636331583' : ''),
    requiredScopes: (process.env.META_REQUIRED_SCOPES || 'pages_show_list,business_management,instagram_basic,instagram_manage_messages,pages_read_engagement')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  },
  tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY || 'change-this-32-byte-secret-key!!',
  openai: {
    apiKey: process.env.OPENAI_API_KEY || '',
    baseURL: process.env.OPENAI_BASE_URL || undefined,
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    temperature: toFloat(process.env.OPENAI_TEMPERATURE, 0.7),
    maxTokens: toInt(process.env.OPENAI_MAX_TOKENS, 500),
  },
  ai: {
    defaultAutoResumeMinutes: toInt(process.env.DEFAULT_AI_AUTO_RESUME_MINUTES, 20),
    minAutoResumeMinutes: toInt(process.env.MIN_AI_AUTO_RESUME_MINUTES, 15),
    maxAutoResumeMinutes: toInt(process.env.MAX_AI_AUTO_RESUME_MINUTES, 20),
  },
  worker: {
    pollMs: toInt(process.env.WORKER_POLL_MS, 2000),
    workerId: process.env.WORKER_ID || `worker-${process.pid}`,
  },
};

export function validateEnv() {
  const missing = [];
  if (env.nodeEnv === 'production') {
    for (const key of requiredInProd) {
      const value = key === 'DATABASE_URL' ? env.databaseUrl
        : key === 'JWT_SECRET' ? env.jwtSecret
        : key === 'META_VERIFY_TOKEN' ? env.meta.verifyToken
        : key === 'TOKEN_ENCRYPTION_KEY' ? env.tokenEncryptionKey
        : process.env[key];
      if (!value || String(value).includes('change-this')) {
        missing.push(key);
      }
    }
  }
  return { ok: missing.length === 0, missing };
}



