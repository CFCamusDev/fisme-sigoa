-- CreateEnum
CREATE TYPE "StudyPlanStatus" AS ENUM ('CURRENT', 'HISTORICAL');

-- CreateTable
CREATE TABLE "study_plans" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "curriculumNumber" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "StudyPlanStatus" NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "study_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "study_plans_programId_status_idx" ON "study_plans"("programId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "study_plans_programId_curriculumNumber_version_key" ON "study_plans"("programId", "curriculumNumber", "version");

-- AddForeignKey
ALTER TABLE "study_plans" ADD CONSTRAINT "study_plans_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Un solo plan vigente por programa (HU-049, D6). Prisma no representa índices parciales.
CREATE UNIQUE INDEX "study_plans_program_current_key"
ON "study_plans"("programId")
WHERE "status" = 'CURRENT';

-- Down manual:
-- DROP INDEX IF EXISTS "study_plans_program_current_key";
-- DROP TABLE IF EXISTS "study_plans";
-- DROP TYPE IF EXISTS "StudyPlanStatus";
