-- Hold resolution workflow: mark resolved → approve resolution

DO $$ BEGIN
  CREATE TYPE "HoldResolutionStatus" AS ENUM ('NONE', 'PENDING_APPROVAL');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "clearance_holds"
  ADD COLUMN IF NOT EXISTS "resolutionStatus" "HoldResolutionStatus" NOT NULL DEFAULT 'NONE';

ALTER TABLE "clearance_holds"
  ADD COLUMN IF NOT EXISTS "internalNotes" TEXT;

ALTER TABLE "clearance_holds"
  ADD COLUMN IF NOT EXISTS "resolutionSubmittedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "clearance_holds_resolutionStatus_idx"
  ON "clearance_holds"("resolutionStatus") WHERE "isActive" = true;
