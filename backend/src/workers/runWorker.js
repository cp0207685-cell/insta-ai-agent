import { runMigrations } from '../utils/migrate.js';
import { startWorker, stopWorker } from './jobWorker.js';
import { pool } from '../config/db.js';
import { logger } from '../utils/logger.js';

async function main() {
  await runMigrations();
  startWorker();
}

async function shutdown() {
  stopWorker();
  await pool.end();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main().catch((err) => {
  logger.error('Worker boot failed', { error: err.message, stack: err.stack });
  process.exit(1);
});
