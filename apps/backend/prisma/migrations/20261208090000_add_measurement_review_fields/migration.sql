-- AlterEnum
ALTER TYPE "CourseMeasurementStatus" ADD VALUE 'SENT';
ALTER TYPE "CourseMeasurementStatus" ADD VALUE 'REVIEWED';

-- AlterTable
ALTER TABLE "course_measurements" ADD COLUMN     "observations" TEXT,
ADD COLUMN     "parametersUsed" JSONB,
ADD COLUMN     "reviewedAt" TIMESTAMP(3),
ADD COLUMN     "submittedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "course_measurements_status_submittedAt_idx" ON "course_measurements"("status", "submittedAt");
