-- CreateEnum
CREATE TYPE "BackupType" AS ENUM ('AUTOMATIC', 'MANUAL');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "BackupFailureReason" AS ENUM ('DUMP_FAILED', 'TIMEOUT', 'INTERRUPTED');

-- CreateTable
CREATE TABLE "backup_records" (
    "id" TEXT NOT NULL,
    "type" "BackupType" NOT NULL,
    "status" "BackupStatus" NOT NULL,
    "fileName" TEXT NOT NULL,
    "sizeBytes" BIGINT,
    "sha256" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "requestedById" TEXT,
    "failureReason" "BackupFailureReason",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "backup_records_fileName_key" ON "backup_records"("fileName");

-- CreateIndex
CREATE INDEX "backup_records_startedAt_idx" ON "backup_records"("startedAt" DESC);

-- CreateIndex
CREATE INDEX "backup_records_status_idx" ON "backup_records"("status");

-- AddForeignKey
ALTER TABLE "backup_records" ADD CONSTRAINT "backup_records_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Un solo backup en curso a la vez (HU-072, D4): la base decide, no una lectura previa.
-- Prisma no expresa índices parciales; no descartar en migraciones futuras.
CREATE UNIQUE INDEX "backup_records_single_in_progress_idx" ON "backup_records" ((true)) WHERE "status" = 'IN_PROGRESS';

-- Coherencia por estado: un backup completo tiene tamaño, huella y fecha de fin; uno fallido, su motivo.
ALTER TABLE "backup_records" ADD CONSTRAINT "backup_records_completed_check"
  CHECK ("status" <> 'COMPLETED' OR ("sizeBytes" IS NOT NULL AND "sha256" IS NOT NULL AND "completedAt" IS NOT NULL));
ALTER TABLE "backup_records" ADD CONSTRAINT "backup_records_failed_check"
  CHECK ("status" <> 'FAILED' OR "failureReason" IS NOT NULL);
