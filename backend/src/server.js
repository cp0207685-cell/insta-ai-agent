import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { Server as SocketIOServer } from 'socket.io';
import { env, validateEnv } from './config/env.js';
import { dbHealthcheck, pool } from './config/db.js';
import { runMigrations } from './utils/migrate.js';
import { ensureDefaultAdmin } from './services/authService.js';
import { setIO } from './services/realtime.js';
import { startWorker, stopWorker } from './workers/jobWorker.js';
import { logger } from './utils/logger.js';
import authRoutes from './routes/auth.js';
import metaRoutes from './routes/meta.js';
import conversationRoutes from './routes/conversations.js';
import settingsRoutes from './routes/settings.js';
import priorityRoutes from './routes/priorityUsers.js';
import dashboardRoutes from './routes/dashboard.js';
import webhookAdminRoutes from './routes/webhookAdmin.js';
import memoryRoutes from './routes/memory.js';
import usersRoutes from './routes/users.js';
import aiProvidersRoutes from './routes/aiProviders.js';
import { requireCsrf } from './middleware/auth.js';

async function initDatabaseWithRetry(maxAttempts = 3) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await runMigrations();
      return await ensureDefaultAdmin();
    } catch (err) {
      if (attempt >= maxAttempts) throw err;
      logger.warn('Cold-start DB init failed, retrying...', { attempt, error: err.message });
      await new Promise((r) => setTimeout(r, 2500));
    }
  }
  return { created: false };
}

async function bootstrap() {
  const envCheck = validateEnv();
  if (!envCheck.ok) {
    logger.warn('Missing/unsafe production env values', { missing: envCheck.missing });
  }

  const seeded = await initDatabaseWithRetry(3);
  if (seeded.created) {
    logger.warn('Default admin created. Change credentials immediately.', { email: seeded.email, password: seeded.password });
  }

  const app = express();
  app.set('trust proxy', 1);

  const server = http.createServer(app);

  const allowedOrigins = new Set([env.frontendUrl, env.appBaseUrl].filter(Boolean));
  const corsOrigin = (origin, cb) => {
    // Allow same-origin/no-origin requests (server-to-server, curl, Render health checks)
    if (!origin) return cb(null, true);
    if (allowedOrigins.has(origin)) return cb(null, true);
    // In production, allow the Render external hostname over https
    try {
      const o = new URL(origin);
      const app = new URL(env.appBaseUrl);
      if (o.host === app.host) return cb(null, true);
    } catch {}
    return cb(null, false);
  };

  const io = new SocketIOServer(server, {
    cors: { origin: corsOrigin, credentials: true },
  });
  setIO(io);

  io.on('connection', (socket) => {
    socket.on('conversation:join', (conversationId) => {
      if (conversationId) socket.join(`conversation:${conversationId}`);
    });
    socket.on('conversation:leave', (conversationId) => {
      if (conversationId) socket.leave(`conversation:${conversationId}`);
    });
  });

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'img-src': ["'self'", 'data:', 'https:'],
        'connect-src': ["'self'", 'ws:', 'wss:', 'https:'],
      },
    },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  }));
  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));
  // Capture raw body for Meta signature verification.
  app.use(express.json({
    limit: '2mb',
    verify: (req, _res, buf) => { req.rawBody = buf; },
  }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: env.nodeEnv === 'production' ? 1000 : 100000, standardHeaders: true, legacyHeaders: false, skip: (req) => req.path === '/health' || req.path === '/ping' });
  app.use('/api', apiLimiter);
  app.use('/api', requireCsrf);

  app.get('/api/ping', (_req, res) => {
    res.json({ ok: true, time: new Date().toISOString() });
  });

  app.get('/api/health', async (_req, res) => {
    try {
      const dbOk = await dbHealthcheck();
      res.json({ ok: true, db: dbOk, env: env.nodeEnv, time: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({ ok: false, db: false, error: err.message });
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/meta', metaRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/priority-users', priorityRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/webhooks', webhookAdminRoutes);
  app.use('/api/memory', memoryRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/ai-providers', aiProvidersRoutes);

  // Optional production static serving
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const frontendDist = path.resolve(__dirname, '../../frontend/dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    logger.error('Unhandled error', { error: err.message, stack: err.stack, meta: err.meta });
    res.status(err.status || 500).json({ error: err.message || 'Internal server error', meta: err.meta || undefined });
  });

  server.listen(env.port, () => {
    logger.info(`Server listening on ${env.port}`, { frontendUrl: env.frontendUrl });
  });

  // Start background worker in same process for simple deployment.
  startWorker();

  // Optional keep-alive ping to external public URL (e.g. Render) so 15-min idle timer resets cleanly
  let keepAliveTimer = null;
  const keepAliveEnabled = process.env.KEEP_ALIVE_ENABLED !== 'false' && env.nodeEnv === 'production' && /^https:\/\//i.test(env.appBaseUrl || '');
  if (keepAliveEnabled) {
    const intervalMs = Math.max(60_000, Number.parseInt(process.env.KEEP_ALIVE_INTERVAL_MS || '600000', 10) || 600_000);
    const pingUrl = `${env.appBaseUrl.replace(/\/$/, '')}/api/ping`;
    const sendKeepAlive = () => {
      fetch(pingUrl, { signal: AbortSignal.timeout(10_000) })
        .then((r) => {
          if (!r.ok) logger.warn('Keep-alive ping non-OK', { status: r.status });
        })
        .catch((err) => {
          logger.warn('Keep-alive ping failed', { error: err.message });
        });
    };
    keepAliveTimer = setInterval(sendKeepAlive, intervalMs);
    keepAliveTimer.unref?.();
    logger.info('Keep-alive pinger enabled', { pingUrl, intervalMs });
  }

  const shutdown = async () => {
    logger.info('Shutting down...');
    if (keepAliveTimer) clearInterval(keepAliveTimer);
    stopWorker();
    io.close();
    server.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  logger.error('Boot failed', { error: err.message || err.code || String(err), stack: err.stack });
  process.exit(1);
});

