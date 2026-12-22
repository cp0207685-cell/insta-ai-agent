import pg from 'pg';
import { randomUUID } from 'crypto';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

const { Pool } = pg;

let _realPool = null;
let _memPool = null;
let _useMem = process.env.USE_PGMEM === 'true';

async function createMemPool() {
  const { newDb } = await import('pg-mem');
  const mem = newDb({ autoCreateForeignKeyIndices: true });
  try { mem.public.registerFunction({ name: 'gen_random_uuid', returns: 'uuid', implementation: () => randomUUID(), impure: true }); } catch {}
  try { mem.public.registerFunction({ name: 'now', returns: 'timestamptz', implementation: () => new Date(), impure: true }); } catch {}
  const adapter = mem.adapters.createPg();
  const MemPool = adapter.Pool;
  const p = new MemPool();
  logger.warn('Using in-memory pg-mem DB (data will not persist). Set a reachable DATABASE_URL for production.');
  return p;
}

function shouldUseSsl(connectionString) {
  if (String(process.env.PG_SSL || '').toLowerCase() === 'true') return true;
  if (String(process.env.PG_SSL || '').toLowerCase() === 'false') return false;
  // Render/managed Postgres URLs commonly include sslmode=require
  if (/sslmode=require/i.test(connectionString || '')) return true;
  // Default to SSL for non-local production DBs
  const isLocal = /localhost|127\.0\.0\.1/i.test(connectionString || '');
  if (env.nodeEnv === 'production' && !isLocal) return true;
  return false;
}

function getRealPool() {
  if (!_realPool) {
    _realPool = new Pool({
      connectionString: env.databaseUrl,
      ssl: shouldUseSsl(env.databaseUrl) ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 20000,
    });
    _realPool.on('error', (err) => logger.error('Unexpected PG pool error', { error: err.message }));
  }
  return _realPool;
}

async function getActivePoolAsync() {
  if (_useMem) {
    if (!_memPool) _memPool = await createMemPool();
    return _memPool;
  }
  return getRealPool();
}

export const pool = new Proxy({}, {
  get(_t, prop) {
    // sync access only works for real pool; mem pool used via async helpers
    const p = _memPool || getRealPool();
    const v = p[prop];
    return typeof v === 'function' ? v.bind(p) : v;
  }
});

export async function query(text, params) {
  try {
    const p = await getActivePoolAsync();
    return await p.query(text, params);
  } catch (err) {
    // Never silently fall back to ephemeral memory in production.
    if (env.nodeEnv !== 'production' && !_useMem && /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|timeout/i.test(String(err.message || err))) {
      logger.error('DB unreachable, falling back to in-memory pg-mem', { error: err.message });
      _useMem = true;
      _memPool = _memPool || await createMemPool();
      return await _memPool.query(text, params);
    }
    throw err;
  }
}

export async function getClient() {
  const p = await getActivePoolAsync();
  return await p.connect();
}

export async function withTransaction(fn) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function dbHealthcheck() {
  const res = await query('SELECT 1 as ok');
  return res.rows[0]?.ok === 1;
}

