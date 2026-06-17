import pool from '../lib/db.js'
import { emitBulkCompleted, emitBulkProgress } from '../lib/websocket.js'
import { notifyBulkProcessingComplete } from './verificationNotification.service.js'

function computeProgressPercent(job) {
  const total = job.uniqueValidCount || 0
  if (total === 0) return 0
  // Creation + verification each count as half of overall progress
  const creationDone = Math.min(job.processedCount, total)
  const verificationDone = Math.min(job.verificationProcessedCount, total)
  return Math.min(100, Math.floor(((creationDone + verificationDone) / (total * 2)) * 100))
}

function toJsonb(value) {
  if (value === null || value === undefined) return null
  return JSON.stringify(value)
}

function rowToJob(row) {
  if (!row) return null
  return {
    jobId: row.id,
    status: row.status,
    initiatedById: row.initiatedById,
    inputCount: row.inputCount,
    uniqueValidCount: row.uniqueValidCount,
    processedCount: row.processedCount,
    verificationProcessedCount: row.verificationProcessedCount,
    createdRequestsCount: row.createdRequestsCount,
    skippedCount: row.skippedCount,
    failedCount: row.failedCount,
    invalidFormatCount: row.invalidFormatCount,
    progressPercent: row.progressPercent,
    results: row.results,
    errors: row.errors ?? [],
    skipped: row.skipped ?? [],
    createdRequestIds: row.createdRequestIds ?? [],
    meta: row.meta,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
  }
}

export async function createBulkJob({ jobId, initiatedById, inputCount, uniqueValidCount, meta }) {
  await pool.query(
    `INSERT INTO bulk_clearance_jobs
       (id, status, "initiatedById", "inputCount", "uniqueValidCount", meta)
     VALUES ($1, 'PROCESSING', $2, $3, $4, $5)`,
    [jobId, initiatedById, inputCount, uniqueValidCount, toJsonb(meta)]
  )
  const job = await getBulkJob(jobId)
  emitBulkProgress({
    jobId,
    status: job.status,
    total: job.uniqueValidCount,
    processed: job.processedCount,
    verificationProcessed: job.verificationProcessedCount,
    percentage: job.progressPercent,
    phase: 'started',
  })
  return job
}

export async function getBulkJob(jobId) {
  const res = await pool.query(`SELECT * FROM bulk_clearance_jobs WHERE id = $1`, [jobId])
  return rowToJob(res.rows[0])
}

export async function updateBulkJob(jobId, patch) {
  const current = await getBulkJob(jobId)
  if (!current) return null

  const merged = {
    ...current,
    ...patch,
    errors: patch.errors ?? current.errors,
    skipped: patch.skipped ?? current.skipped,
    createdRequestIds: patch.createdRequestIds ?? current.createdRequestIds,
  }

  const progressPercent = computeProgressPercent({
    uniqueValidCount: merged.uniqueValidCount,
    processedCount: merged.processedCount,
    verificationProcessedCount: merged.verificationProcessedCount,
  })

  await pool.query(
    `UPDATE bulk_clearance_jobs SET
       status = COALESCE($2, status),
       "processedCount" = COALESCE($3, "processedCount"),
       "verificationProcessedCount" = COALESCE($4, "verificationProcessedCount"),
       "createdRequestsCount" = COALESCE($5, "createdRequestsCount"),
       "skippedCount" = COALESCE($6, "skippedCount"),
       "failedCount" = COALESCE($7, "failedCount"),
       "invalidFormatCount" = COALESCE($8, "invalidFormatCount"),
       "progressPercent" = $9,
       results = COALESCE($10, results),
       errors = COALESCE($11, errors),
       skipped = COALESCE($12, skipped),
       "createdRequestIds" = COALESCE($13, "createdRequestIds"),
       meta = COALESCE($14, meta)
     WHERE id = $1`,
    [
      jobId,
      patch.status ?? null,
      patch.processedCount ?? null,
      patch.verificationProcessedCount ?? null,
      patch.createdRequestsCount ?? null,
      patch.skippedCount ?? null,
      patch.failedCount ?? null,
      patch.invalidFormatCount ?? null,
      progressPercent,
      patch.results !== undefined ? toJsonb(patch.results) : null,
      patch.errors !== undefined ? toJsonb(patch.errors) : null,
      patch.skipped !== undefined ? toJsonb(patch.skipped) : null,
      patch.createdRequestIds !== undefined ? toJsonb(patch.createdRequestIds) : null,
      patch.meta !== undefined ? toJsonb(patch.meta) : null,
    ]
  )

  const job = await getBulkJob(jobId)
  emitBulkProgress({
    jobId,
    status: job.status,
    total: job.uniqueValidCount,
    processed: job.processedCount,
    verificationProcessed: job.verificationProcessedCount,
    percentage: job.progressPercent,
    phase: patch.phase ?? 'processing',
  })
  return job
}

export async function completeBulkJob(jobId, report) {
  await pool.query(
    `UPDATE bulk_clearance_jobs SET
       status = 'COMPLETED',
       "progressPercent" = 100,
       results = $2,
       errors = $3,
       skipped = $4,
       "createdRequestIds" = $5,
       "createdRequestsCount" = $6,
       "skippedCount" = $7,
       "failedCount" = $8,
       "invalidFormatCount" = $9,
       "processedCount" = $10,
       "verificationProcessedCount" = $11,
       "completedAt" = NOW()
     WHERE id = $1`,
    [
      jobId,
      toJsonb(report.results ?? {}),
      toJsonb(report.errors ?? []),
      toJsonb(report.skipped ?? []),
      toJsonb(report.createdRequestIds ?? []),
      report.createdRequestsCount ?? 0,
      report.skippedCount ?? 0,
      report.failedCount ?? 0,
      report.invalidFormatCount ?? 0,
      report.processedCount ?? report.uniqueValidCount ?? 0,
      report.verificationProcessedCount ?? report.processedCount ?? 0,
    ]
  )

  const job = await getBulkJob(jobId)
  emitBulkCompleted({
    jobId,
    status: 'COMPLETED',
    report: job,
  })

  if (job?.initiatedById) {
    try {
      await notifyBulkProcessingComplete({
        jobId,
        initiatedById: job.initiatedById,
        report: job,
      })
    } catch (err) {
      console.warn('Failed to send bulk completion notification:', err.message)
    }
  }

  return job
}
