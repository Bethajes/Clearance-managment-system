-- CreateEnum (safe: only add if not exists)
DO $$ BEGIN
  CREATE TYPE "ClearanceStatus" AS ENUM ('PENDING', 'PARTIALLY_CLEARED', 'CLEARED', 'BLOCKED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "DepartmentApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable clearance_departments
CREATE TABLE IF NOT EXISTS "clearance_departments" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clearance_departments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "clearance_departments_code_key" ON "clearance_departments"("code");

-- CreateTable department_assignments
CREATE TABLE IF NOT EXISTS "department_assignments" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "isApprover" BOOLEAN NOT NULL DEFAULT true,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "department_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "department_assignments_departmentId_userId_key" ON "department_assignments"("departmentId", "userId");

-- CreateTable clearance_requests
CREATE TABLE IF NOT EXISTS "clearance_requests" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "requestedById" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "ClearanceStatus" NOT NULL DEFAULT 'PENDING',
    "blocked" BOOLEAN NOT NULL DEFAULT false,
    "blockedReason" TEXT,
    "blockedByLaptopId" TEXT,
    "academicYear" TEXT,
    "semester" TEXT,
    "requestType" TEXT NOT NULL DEFAULT 'GRADUATION',
    "certificateUrl" TEXT,

    CONSTRAINT "clearance_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "clearance_requests_studentId_status_idx" ON "clearance_requests"("studentId", "status");
CREATE INDEX IF NOT EXISTS "clearance_requests_status_requestedAt_idx" ON "clearance_requests"("status", "requestedAt");

-- CreateTable clearance_approvals
CREATE TABLE IF NOT EXISTS "clearance_approvals" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "approverId" TEXT,
    "status" "DepartmentApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "comment" TEXT,
    "actedAt" TIMESTAMP(3),
    "issueType" TEXT,
    "issueDescription" TEXT,
    "autoApproved" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "clearance_approvals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "clearance_approvals_requestId_departmentId_key" ON "clearance_approvals"("requestId", "departmentId");

-- CreateTable clearance_audit_logs
CREATE TABLE IF NOT EXISTS "clearance_audit_logs" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "performedById" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clearance_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "clearance_audit_logs_requestId_createdAt_idx" ON "clearance_audit_logs"("requestId", "createdAt");

-- AddForeignKey constraints (safe: only add if not exists)
DO $$ BEGIN
  ALTER TABLE "department_assignments" ADD CONSTRAINT "department_assignments_departmentId_fkey"
    FOREIGN KEY ("departmentId") REFERENCES "clearance_departments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "department_assignments" ADD CONSTRAINT "department_assignments_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "clearance_requests" ADD CONSTRAINT "clearance_requests_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "clearance_requests" ADD CONSTRAINT "clearance_requests_requestedById_fkey"
    FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "clearance_requests" ADD CONSTRAINT "clearance_requests_blockedByLaptopId_fkey"
    FOREIGN KEY ("blockedByLaptopId") REFERENCES "Laptop"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "clearance_approvals" ADD CONSTRAINT "clearance_approvals_requestId_fkey"
    FOREIGN KEY ("requestId") REFERENCES "clearance_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "clearance_approvals" ADD CONSTRAINT "clearance_approvals_departmentId_fkey"
    FOREIGN KEY ("departmentId") REFERENCES "clearance_departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "clearance_approvals" ADD CONSTRAINT "clearance_approvals_approverId_fkey"
    FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "clearance_audit_logs" ADD CONSTRAINT "clearance_audit_logs_requestId_fkey"
    FOREIGN KEY ("requestId") REFERENCES "clearance_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "clearance_audit_logs" ADD CONSTRAINT "clearance_audit_logs_performedById_fkey"
    FOREIGN KEY ("performedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Seed default clearance departments
INSERT INTO "clearance_departments" ("id", "code", "name", "description", "orderIndex")
VALUES
  (gen_random_uuid(), 'REGISTRAR',       'Registrar Office',        'Academic records and enrollment clearance', 1),
  (gen_random_uuid(), 'LIBRARY',         'Library Office',          'Library books and resources clearance',     2),
  (gen_random_uuid(), 'FINANCE',         'Finance Office',          'Tuition fees and financial clearance',      3),
  (gen_random_uuid(), 'DORM',            'Dormitory Office',        'Dormitory and housing clearance',           4),
  (gen_random_uuid(), 'DEPARTMENT',      'Department Office',       'Academic department clearance',             5),
  (gen_random_uuid(), 'LAPTOP_SECURITY', 'Laptop Security Office',  'Laptop registration and security clearance',6)
ON CONFLICT ("code") DO NOTHING;
