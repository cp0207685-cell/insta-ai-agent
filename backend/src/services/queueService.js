import { query, withTransaction } from '../config/db.js';
import { logger } from '../utils/logger.js';

export async function enqueueJob({ jobType, conversationId = null, payload = {}, runAt = new Date(), dedupeKey = null, maxAttempts = 5 }) {
  const res = await query(
    `INSERT INTO scheduled_jobs (job_type, conversation_id, payload, run_at, dedupe_key, max_attempts)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (job_type, dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('pending', 'processing')
     DO NOTHING
     RETURNING *`,
    [jobType, conversationId, JSON.stringify(payload), runAt, dedupeKey, maxAttempts]
  );
  return res.rows[0] || null;
}

export async function claimNextJobs(workerId, limit = 5) {
  return withTransaction(async (client) => {
    const res = await client.query(
      `WITH picked AS (
         SELECT id FROM scheduled_jobs
         WHERE status = 'pending' AND run_at <= NOW()
         ORDER BY run_at ASC, created_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT $1
       )
       UPDATE scheduled_jobs j
       SET status='processing', locked_at=NOW(), locked_by=$2, attempts = attempts + 1, updated_at=NOW()
       FROM picked
       WHERE j.id = picked.id
       RETURNING j.*`,
      [limit, workerId]
    );
    return res.rows;
  });
}

export async function completeJob(id) {
  await query(
    `UPDATE scheduled_jobs SET status='completed', completed_at=NOW(), locked_at=NULL, locked_by=NULL, updated_at=NOW() WHERE id=$1`,
    [id]
  );
}

export async function failJob(job, error) {
  const attempts = Number(job.attempts || 0);
  const maxAttempts = Number(job.max_attempts || 5);
  const shouldRetry = attempts < maxAttempts;
  const backoffSeconds = Math.min(300, Math.pow(2, Math.max(1, attempts)) * 5); // 10s,20s,40s...
  const nextRun = new Date(Date.now() + backoffSeconds * 1000);
  if (shouldRetry) {
    await query(
      `UPDATE scheduled_jobs SET status='pending', run_at=$2, last_error=$3, locked_at=NULL, locked_by=NULL, updated_at=NOW() WHERE id=$1`,
      [job.id, nextRun, String(error?.message || error).slice(0, 2000)]
    );
    logger.warn('Job failed, scheduled retry', { jobId: job.id, type: job.job_type, attempts, nextRun: nextRun.toISOString() });
  } else {
    await query(
      `UPDATE scheduled_jobs SET status='failed', last_error=$2, locked_at=NULL, locked_by=NULL, updated_at=NOW() WHERE id=$1`,
      [job.id, String(error?.message || error).slice(0, 2000)]
    );
    logger.error('Job failed permanently', { jobId: job.id, type: job.job_type, attempts });
  }
}

export async function cancelJobsByDedupePrefix(prefix) {
  await query(
    `UPDATE scheduled_jobs SET status='cancelled', updated_at=NOW() WHERE dedupe_key LIKE $1 AND status='pending'`,
    [prefix]
  );
}

export async function cancelPendingAutoResume(conversationId) {
  await query(
    `UPDATE scheduled_jobs
     SET status='cancelled', updated_at=NOW()
     WHERE conversation_id=$1 AND job_type='auto_resume_conversation' AND status='pending'`,
    [conversationId]
  );
}

export async function scheduleAutoResume(conversationId, runAt) {
  await cancelPendingAutoResume(conversationId);
  return enqueueJob({
    jobType: 'auto_resume_conversation',
    conversationId,
    runAt,
    payload: { conversationId, scheduledFor: runAt.toISOString() },
    dedupeKey: `auto_resume:${conversationId}:${runAt.toISOString()}`,
    maxAttempts: 3,
  });
}
