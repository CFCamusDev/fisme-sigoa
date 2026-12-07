-- CreateEnum
CREATE TYPE "PlanAssessmentStatus" AS ENUM ('DRAFT', 'APPROVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "MeasurementType" AS ENUM ('DIRECT', 'INDIRECT');

-- CreateTable
CREATE TABLE "plan_assessments" (
    "id" TEXT NOT NULL,
    "executionId" TEXT NOT NULL,
    "semesterId" TEXT NOT NULL,
    "catalogVersionId" TEXT NOT NULL,
    "status" "PlanAssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plan_assessments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plan_assessments_executionId_key" ON "plan_assessments"("executionId");

-- CreateIndex
CREATE INDEX "plan_assessments_semesterId_idx" ON "plan_assessments"("semesterId");

-- CreateIndex
CREATE INDEX "plan_assessments_catalogVersionId_idx" ON "plan_assessments"("catalogVersionId");

-- AddForeignKey
ALTER TABLE "plan_assessments" ADD CONSTRAINT "plan_assessments_executionId_fkey" FOREIGN KEY ("executionId") REFERENCES "process_executions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_assessments" ADD CONSTRAINT "plan_assessments_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "semesters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_assessments" ADD CONSTRAINT "plan_assessments_catalogVersionId_fkey" FOREIGN KEY ("catalogVersionId") REFERENCES "catalog_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraint
ALTER TABLE "plan_assessments"
ADD CONSTRAINT "plan_assessments_approval_consistency_check"
CHECK (("status" = 'APPROVED' OR "status" = 'CLOSED') = ("approvedAt" IS NOT NULL AND "approvedBy" IS NOT NULL));
