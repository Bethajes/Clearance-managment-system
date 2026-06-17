-- DropIndex
DROP INDEX "disciplinary_records_studentId_idx";

-- DropIndex
DROP INDEX "dormitory_inspections_studentId_idx";

-- DropIndex
DROP INDEX "financial_transactions_studentId_idx";

-- DropIndex
DROP INDEX "library_records_studentId_idx";

-- DropIndex
DROP INDEX "project_equipment_studentId_idx";

-- DropIndex
DROP INDEX "service_obligations_studentId_idx";

-- CreateIndex
CREATE INDEX "Laptop_ownerId_idx" ON "Laptop"("ownerId");

-- CreateIndex
CREATE INDEX "Laptop_verifiedById_idx" ON "Laptop"("verifiedById");

-- CreateIndex
CREATE INDEX "clearance_approvals_departmentId_status_idx" ON "clearance_approvals"("departmentId", "status");

-- CreateIndex
CREATE INDEX "clearance_approvals_requestId_idx" ON "clearance_approvals"("requestId");

-- CreateIndex
CREATE INDEX "disciplinary_records_studentId_severity_idx" ON "disciplinary_records"("studentId", "severity");

-- CreateIndex
CREATE INDEX "dormitory_inspections_studentId_status_idx" ON "dormitory_inspections"("studentId", "status");

-- CreateIndex
CREATE INDEX "financial_transactions_studentId_status_idx" ON "financial_transactions"("studentId", "status");

-- CreateIndex
CREATE INDEX "library_records_studentId_status_idx" ON "library_records"("studentId", "status");

-- CreateIndex
CREATE INDEX "project_equipment_studentId_status_idx" ON "project_equipment"("studentId", "status");

-- CreateIndex
CREATE INDEX "service_obligations_studentId_status_idx" ON "service_obligations"("studentId", "status");

-- AddForeignKey
ALTER TABLE "notification_channel_preferences" ADD CONSTRAINT "notification_channel_preferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "bulk_clearance_jobs_initiated_by_idx" RENAME TO "bulk_clearance_jobs_initiatedById_idx";

-- RenameIndex
ALTER INDEX "notification_channel_preferences_user_channel_key" RENAME TO "notification_channel_preferences_userId_channel_key";

-- RenameIndex
ALTER INDEX "notification_channel_preferences_userid_idx" RENAME TO "notification_channel_preferences_userId_idx";

-- RenameIndex
ALTER INDEX "notification_deliveries_eventtype_idx" RENAME TO "notification_deliveries_eventType_idx";

-- RenameIndex
ALTER INDEX "notification_deliveries_userid_idx" RENAME TO "notification_deliveries_userId_idx";
