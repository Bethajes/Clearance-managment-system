-- Exception-Based Clearance Model: Add ClearanceHold table and enums

-- CreateEnum HoldSeverity
DO $$ BEGIN
  CREATE TYPE "HoldSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- CreateEnum HoldType
DO $$ BEGIN
  CREATE TYPE "HoldType" AS ENUM (
    'UNRETURNED_BOOK',
    'UNPAID_FEE',
    'MISSING_DOCUMENT',
    'EQUIPMENT_NOT_RETURNED',
    'PROPERTY_DAMAGE',
    'ACADEMIC_ISSUE',
    'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- CreateTable clearance_holds
CREATE TABLE IF NOT EXISTS "clearance_holds" (
    "id"                     TEXT NOT NULL,
    "studentId"              TEXT NOT NULL,
    "departmentId"           TEXT NOT NULL,
    "placedById"             TEXT NOT NULL,
    "holdType"               "HoldType" NOT NULL DEFAULT 'OTHER',
    "severity"               "HoldSeverity" NOT NULL DEFAULT 'MEDIUM',
    "reason"                 TEXT NOT NULL,
    "expectedResolutionDate" TIMESTAMP(3),
    "isActive"               BOOLEAN NOT NULL DEFAULT true,
    "resolvedAt"             TIMESTAMP(3),
    "resolvedById"           TEXT,
    "resolutionNote"         TEXT,
    "createdAt"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clearance_holds_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "clearance_holds" ADD CONSTRAINT "clearance_holds_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "clearance_holds" ADD CONSTRAINT "clearance_holds_departmentId_fkey"
    FOREIGN KEY ("departmentId") REFERENCES "clearance_departments"("id") ON UPDATE CASCADE;

ALTER TABLE "clearance_holds" ADD CONSTRAINT "clearance_holds_placedById_fkey"
    FOREIGN KEY ("placedById") REFERENCES "User"("id") ON UPDATE CASCADE;

ALTER TABLE "clearance_holds" ADD CONSTRAINT "clearance_holds_resolvedById_fkey"
    FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "clearance_holds_studentId_isActive_idx" ON "clearance_holds"("studentId", "isActive");
CREATE INDEX IF NOT EXISTS "clearance_holds_departmentId_isActive_idx" ON "clearance_holds"("departmentId", "isActive");
CREATE INDEX IF NOT EXISTS "clearance_holds_createdAt_idx" ON "clearance_holds"("createdAt");
