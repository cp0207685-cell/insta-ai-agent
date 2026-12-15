import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, getClient } from '../config/db.js';
import { logger } from './logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations() {
  const client = await getClient();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      id SERIAL PRIMARY KEY,
      filename TEXT NOT NULL UNIQUE,
      executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);

    const migrationsDir = path.resolve(__dirname, '../../migrations');
    const files = fs.existsSync(migrationsDir)
      ? fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
      : [];

    const done = await client.query('SELECT filename FROM schema_migrations ORDER BY filename');
    const doneSet = new Set(done.rows.map((r) => r.filename));

    for (const file of files) {
      if (doneSet.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      try {
        // Migration files may include their own BEGIN/COMMIT.
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations(filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING',
          [file]
        );
        logger.info(`Applied migration ${file}`);
      } catch (err) {
        logger.error(`Migration ${file} failed`, { error: err.message });
        throw err;
      }
    }

    logger.info('Migrations up to date');
  } finally {
    client.release();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runMigrations()
    .then(() => pool.end())
    .catch(async (err) => {
      logger.error('Migration failed', { error: err.message });
      try { await pool.end(); } catch {}
      process.exit(1);
    });
}
