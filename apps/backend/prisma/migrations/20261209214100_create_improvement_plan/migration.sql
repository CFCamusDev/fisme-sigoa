-- CreateEnum
CREATE TYPE "ImprovementPlanStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED');

-- AlterTable
ALTER TABLE "improvement_actions" ADD COLUMN "planId" TEXT;

-- CreateTable
CREATE TABLE "improvement_plans" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "status" "ImprovementPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "resolutionId" TEXT,
    "submittedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "improvement_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "improvement_actions_planId_idx" ON "improvement_actions"("planId");

-- CreateIndex
CREATE UNIQUE INDEX "improvement_plans_resolutionId_key" ON "improvement_plans"("resolutionId");

-- CreateIndex
CREATE INDEX "improvement_plans_status_idx" ON "improvement_plans"("status");

-- CreateIndex
CREATE INDEX "improvement_plans_resolutionId_idx" ON "improvement_plans"("resolutionId");

-- CreateIndex
CREATE UNIQUE INDEX "improvement_plans_programId_year_key" ON "improvement_plans"("programId", "year");

-- AddForeignKey
ALTER TABLE "improvement_plans" ADD CONSTRAINT "improvement_plans_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_plans" ADD CONSTRAINT "improvement_plans_resolutionId_fkey" FOREIGN KEY ("resolutionId") REFERENCES "resolutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_actions" ADD CONSTRAINT "improvement_actions_planId_fkey" FOREIGN KEY ("planId") REFERENCES "improvement_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Si el plan está en aprobación o aprobado, debe tener una resolución asociada (RF-065).
ALTER TABLE "improvement_plans" ADD CONSTRAINT "improvement_plans_resolution_check" CHECK (
    "status" = 'DRAFT' OR "resolutionId" IS NOT NULL
);
