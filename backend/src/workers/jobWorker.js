import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { claimNextJobs, completeJob, failJob } from '../services/queueService.js';
import { processWebhookEventJob, processInboundMessageJob, processAutoResumeJob, syncInstagramInbox } from '../services/inboxService.js';

let running = false;
let timer = null;
let lastSyncAt = 0;
const SYNC_INTERVAL_MS = Number.parseInt(process.env.IG_SYNC_INTERVAL_MS || '20000', 10);

async function dispatch(job) {
  switch (job.job_type) {
    case 'process_webhook_event':
      return processWebhookEventJob(job.payload);
    case 'process_inbound_message':
      return processInboundMessageJob(job.payload);
    case 'auto_resume_conversation':
      return processAutoResumeJob(job.payload);
    default:
      throw new Error(`Unknown job type: ${job.job_type}`);
  }
}

export async function tickOnce() {
  if (Date.now() - lastSyncAt >= SYNC_INTERVAL_MS) {
    lastSyncAt = Date.now();
    try {
      const syncRes = await syncInstagramInbox({ autoEnqueue: true });
      if (syncRes?.newInbound > 0 || syncRes?.enqueued > 0) {
        logger.info('Instagram inbox sync found new messages', syncRes);
      }
    } catch (err) {
      logger.warn('Instagram inbox sync failed (non-fatal)', { error: err.message });
    }
  }
  const jobs = await claimNextJobs(env.worker.workerId, 5);
  for (const job of jobs) {
    try {
      logger.info('Job started', { id: job.id, type: job.job_type, attempts: job.attempts });
      const result = await dispatch(job);
      await completeJob(job.id);
      logger.info('Job completed', { id: job.id, type: job.job_type, result });
    } catch (err) {
      logger.error('Job error', { id: job.id, type: job.job_type, error: err.message, stack: err.stack });
      await failJob(job, err);
    }
  }
  return jobs.length;
}

export function startWorker() {
  if (running) return;
  running = true;
  const loop = async () => {
    if (!running) return;
    try {
      await tickOnce();
    } catch (err) {
      logger.error('Worker loop error', { error: err.message, stack: err.stack });
    } finally {
      if (running) timer = setTimeout(loop, env.worker.pollMs);
    }
  };
  logger.info('Worker started', { workerId: env.worker.workerId, pollMs: env.worker.pollMs });
  loop();
}

export function stopWorker() {
  running = false;
  if (timer) clearTimeout(timer);
  timer = null;
  logger.info('Worker stopped');
}
