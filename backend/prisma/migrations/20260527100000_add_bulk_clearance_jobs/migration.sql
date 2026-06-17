-- Bulk clearance job tracking (Requirements 4.4, Property 20)

CREATE TABLE IF NOT EXISTS bulk_clearance_jobs (
  id TEXT NOT NULL PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'PENDING',
  "initiatedById" TEXT,
  "inputCount" INTEGER NOT NULL DEFAULT 0,
  "uniqueValidCount" INTEGER NOT NULL DEFAULT 0,
  "processedCount" INTEGER NOT NULL DEFAULT 0,
  "verificationProcessedCount" INTEGER NOT NULL DEFAULT 0,
  "createdRequestsCount" INTEGER NOT NULL DEFAULT 0,
  "skippedCount" INTEGER NOT NULL DEFAULT 0,
  "failedCount" INTEGER NOT NULL DEFAULT 0,
  "invalidFormatCount" INTEGER NOT NULL DEFAULT 0,
  "progressPercent" INTEGER NOT NULL DEFAULT 0,
  results JSONB,
  errors JSONB NOT NULL DEFAULT '[]',
  skipped JSONB NOT NULL DEFAULT '[]',
  "createdRequestIds" JSONB NOT NULL DEFAULT '[]',
  meta JSONB,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3)
);

CREATE INDEX IF NOT EXISTS bulk_clearance_jobs_status_idx ON bulk_clearance_jobs (status);
CREATE INDEX IF NOT EXISTS bulk_clearance_jobs_initiated_by_idx ON bulk_clearance_jobs ("initiatedById");
