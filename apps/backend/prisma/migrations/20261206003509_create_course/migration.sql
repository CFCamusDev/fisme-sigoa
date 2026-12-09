-- CreateTable
CREATE TABLE "courses" (
    "id" TEXT NOT NULL,
    "studyPlanId" TEXT NOT NULL,
    "cycle" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "credits" INTEGER NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "courses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "courses_studyPlanId_cycle_idx" ON "courses"("studyPlanId", "cycle");

-- CreateIndex
CREATE UNIQUE INDEX "courses_studyPlanId_code_key" ON "courses"("studyPlanId", "code");

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_studyPlanId_fkey" FOREIGN KEY ("studyPlanId") REFERENCES "study_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Restricciones de rango (HU-050, D2)
ALTER TABLE "courses" ADD CONSTRAINT "courses_cycle_check" CHECK ("cycle" BETWEEN 1 AND 12);
ALTER TABLE "courses" ADD CONSTRAINT "courses_credits_check" CHECK ("credits" BETWEEN 1 AND 30);

-- Down manual:
-- DROP TABLE IF EXISTS "courses";
