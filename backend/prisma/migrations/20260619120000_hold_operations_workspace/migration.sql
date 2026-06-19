-- Hold operations workspace: ICT asset type, evidence, audit logs, officer notes

-- Add ICT_ASSET_ISSUE to HoldType enum
DO $$ BEGIN
  ALTER TYPE "HoldType" ADD VALUE IF NOT EXISTS 'ICT_ASSET_ISSUE';
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Evidence attachment on holds
ALTER TABLE "clearance_holds" ADD COLUMN IF NOT EXISTS "evidenceUrl" TEXT;

-- Hold audit trail
CREATE TABLE IF NOT EXISTS "hold_audit_logs" (
    "id"             TEXT NOT NULL,
    "studentId"      TEXT NOT NULL,
    "departmentId"   TEXT,
    "holdId"         TEXT,
    "performedById"  TEXT NOT NULL,
    "action"         TEXT NOT NULL,
    "reason"         TEXT,
    "previousStatus" TEXT,
    "newStatus"      TEXT,
    "ipAddress"      TEXT,
    "meta"           JSONB,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "hold_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "hold_audit_logs_studentId_createdAt_idx"
  ON "hold_audit_logs"("studentId", "createdAt" DESC);

-- Officer notes on students
CREATE TABLE IF NOT EXISTS "officer_student_notes" (
    "id"           TEXT NOT NULL,
    "studentId"    TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "authorId"     TEXT NOT NULL,
    "note"         TEXT NOT NULL,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "officer_student_notes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "officer_student_notes_studentId_idx"
  ON "officer_student_notes"("studentId", "createdAt" DESC);

ALTER TABLE "hold_audit_logs" ADD CONSTRAINT "hold_audit_logs_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "officer_student_notes" ADD CONSTRAINT "officer_student_notes_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
