-- CreateEnum
CREATE TYPE "LaptopSecurityStatus" AS ENUM ('OK', 'LOST', 'STOLEN');

-- CreateEnum
CREATE TYPE "LibraryRecordStatus" AS ENUM ('ACTIVE', 'RETURNED', 'OVERDUE', 'LOST');

-- CreateEnum
CREATE TYPE "FinancialTransactionStatus" AS ENUM ('PAID', 'PENDING', 'OVERDUE', 'WAIVED');

-- CreateEnum
CREATE TYPE "FinancialTransactionType" AS ENUM ('TUITION', 'FEE', 'FINE', 'OTHER');

-- CreateEnum
CREATE TYPE "DormitoryInspectionStatus" AS ENUM ('PASSED', 'FAILED', 'PENDING');

-- CreateEnum
CREATE TYPE "DisciplinarySeverity" AS ENUM ('MINOR', 'MAJOR', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ServiceObligationStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE');

-- CreateEnum
CREATE TYPE "ProjectEquipmentStatus" AS ENUM ('CHECKED_OUT', 'RETURNED', 'OVERDUE', 'DAMAGED');

-- CreateEnum
CREATE TYPE "AutoVerificationStatus" AS ENUM ('PENDING', 'AUTO_APPROVED', 'NEEDS_REVIEW', 'REJECTED', 'BLOCKED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'LIBRARY_OFFICER';
ALTER TYPE "Role" ADD VALUE 'FINANCE_OFFICER';
ALTER TYPE "Role" ADD VALUE 'DORM_OFFICER';
ALTER TYPE "Role" ADD VALUE 'REGISTRAR_OFFICER';
ALTER TYPE "Role" ADD VALUE 'DEPARTMENT_OFFICER';
ALTER TYPE "Role" ADD VALUE 'LAPTOP_SECURITY_OFFICER';

-- AlterTable
ALTER TABLE "Laptop" ADD COLUMN     "securityStatus" "LaptopSecurityStatus" NOT NULL DEFAULT 'OK';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "clearanceRequestId" TEXT,
ADD COLUMN     "studentId" TEXT;

-- AlterTable
ALTER TABLE "clearance_approvals" ADD COLUMN     "needsManualReview" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reviewReasons" JSONB,
ADD COLUMN     "verificationFailureReasons" JSONB,
ADD COLUMN     "verificationResult" JSONB,
ADD COLUMN     "verificationStatus" "AutoVerificationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "verifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "laptop_transfer_logs" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "transferredAt" SET DATA TYPE TIMESTAMP(3);

-- CreateTable
CREATE TABLE "library_records" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "bookIsbn" TEXT,
    "bookTitle" TEXT,
    "borrowDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "returnDate" TIMESTAMP(3),
    "fineAmount" DECIMAL(10,2),
    "status" "LibraryRecordStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "library_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_transactions" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "transactionType" "FinancialTransactionType" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "paymentDate" TIMESTAMP(3),
    "academicYear" TEXT,
    "semester" TEXT,
    "status" "FinancialTransactionStatus" NOT NULL DEFAULT 'PENDING',
    "description" TEXT,
    "referenceNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dormitory_inspections" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "roomNumber" TEXT,
    "inspectionDate" TIMESTAMP(3),
    "inspectorId" TEXT,
    "status" "DormitoryInspectionStatus" NOT NULL DEFAULT 'PENDING',
    "issues" TEXT,
    "resolvedDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dormitory_inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disciplinary_records" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "incidentDate" TIMESTAMP(3),
    "description" TEXT,
    "severity" "DisciplinarySeverity" NOT NULL DEFAULT 'MINOR',
    "resolution" TEXT,
    "resolvedDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disciplinary_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_obligations" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "obligationType" TEXT,
    "hoursRequired" INTEGER,
    "hoursCompleted" INTEGER,
    "deadlineDate" TIMESTAMP(3),
    "status" "ServiceObligationStatus" NOT NULL DEFAULT 'PENDING',
    "description" TEXT,
    "supervisorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_obligations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_equipment" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "projectCode" TEXT,
    "equipmentId" TEXT,
    "equipmentName" TEXT,
    "checkoutDate" TIMESTAMP(3),
    "expectedReturnDate" TIMESTAMP(3),
    "actualReturnDate" TIMESTAMP(3),
    "conditionOnReturn" TEXT,
    "status" "ProjectEquipmentStatus" NOT NULL DEFAULT 'CHECKED_OUT',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_cache" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "departmentCode" TEXT NOT NULL,
    "verificationResult" JSONB,
    "verificationStatus" "AutoVerificationStatus" NOT NULL DEFAULT 'PENDING',
    "verifiedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_cache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_audit_logs" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "departmentCode" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "performedById" TEXT,
    "oldStatus" TEXT,
    "newStatus" TEXT,
    "verificationData" JSONB,
    "justification" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "library_records_studentId_idx" ON "library_records"("studentId");

-- CreateIndex
CREATE INDEX "library_records_status_idx" ON "library_records"("status");

-- CreateIndex
CREATE INDEX "financial_transactions_studentId_idx" ON "financial_transactions"("studentId");

-- CreateIndex
CREATE INDEX "financial_transactions_status_idx" ON "financial_transactions"("status");

-- CreateIndex
CREATE INDEX "financial_transactions_academicYear_semester_idx" ON "financial_transactions"("academicYear", "semester");

-- CreateIndex
CREATE INDEX "dormitory_inspections_studentId_idx" ON "dormitory_inspections"("studentId");

-- CreateIndex
CREATE INDEX "dormitory_inspections_status_idx" ON "dormitory_inspections"("status");

-- CreateIndex
CREATE INDEX "disciplinary_records_studentId_idx" ON "disciplinary_records"("studentId");

-- CreateIndex
CREATE INDEX "disciplinary_records_severity_idx" ON "disciplinary_records"("severity");

-- CreateIndex
CREATE INDEX "service_obligations_studentId_idx" ON "service_obligations"("studentId");

-- CreateIndex
CREATE INDEX "service_obligations_status_idx" ON "service_obligations"("status");

-- CreateIndex
CREATE INDEX "project_equipment_studentId_idx" ON "project_equipment"("studentId");

-- CreateIndex
CREATE INDEX "project_equipment_status_idx" ON "project_equipment"("status");

-- CreateIndex
CREATE INDEX "verification_cache_studentId_departmentCode_idx" ON "verification_cache"("studentId", "departmentCode");

-- CreateIndex
CREATE INDEX "verification_cache_expiresAt_idx" ON "verification_cache"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "verification_cache_studentId_departmentCode_key" ON "verification_cache"("studentId", "departmentCode");

-- CreateIndex
CREATE INDEX "verification_audit_logs_studentId_idx" ON "verification_audit_logs"("studentId");

-- CreateIndex
CREATE INDEX "verification_audit_logs_departmentCode_idx" ON "verification_audit_logs"("departmentCode");

-- CreateIndex
CREATE INDEX "verification_audit_logs_createdAt_idx" ON "verification_audit_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "library_records" ADD CONSTRAINT "library_records_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_transactions" ADD CONSTRAINT "financial_transactions_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dormitory_inspections" ADD CONSTRAINT "dormitory_inspections_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dormitory_inspections" ADD CONSTRAINT "dormitory_inspections_inspectorId_fkey" FOREIGN KEY ("inspectorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disciplinary_records" ADD CONSTRAINT "disciplinary_records_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_obligations" ADD CONSTRAINT "service_obligations_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_equipment" ADD CONSTRAINT "project_equipment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_cache" ADD CONSTRAINT "verification_cache_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_audit_logs" ADD CONSTRAINT "verification_audit_logs_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_audit_logs" ADD CONSTRAINT "verification_audit_logs_performedById_fkey" FOREIGN KEY ("performedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
