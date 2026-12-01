-- CreateEnum
CREATE TYPE "SurveySectionKind" AS ENUM ('RESPONDENT', 'PROCESS', 'OPEN');

-- CreateTable
CREATE TABLE "survey_sections" (
    "id" TEXT NOT NULL,
    "surveyId" TEXT NOT NULL,
    "kind" "SurveySectionKind" NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "processExecutionId" TEXT,
    "processType" "ProcessType",
    "templateVersionId" TEXT,
    "catalogVersionId" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "survey_sections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "survey_sections_surveyId_idx" ON "survey_sections"("surveyId");

-- CreateIndex
CREATE INDEX "survey_sections_processExecutionId_idx" ON "survey_sections"("processExecutionId");

-- CreateIndex
CREATE INDEX "survey_sections_templateVersionId_idx" ON "survey_sections"("templateVersionId");

-- CreateIndex
CREATE INDEX "survey_sections_catalogVersionId_idx" ON "survey_sections"("catalogVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "survey_sections_surveyId_order_key" ON "survey_sections"("surveyId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "survey_sections_surveyId_processExecutionId_key" ON "survey_sections"("surveyId", "processExecutionId");

-- AddForeignKey
ALTER TABLE "survey_sections" ADD CONSTRAINT "survey_sections_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "surveys"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_sections" ADD CONSTRAINT "survey_sections_processExecutionId_fkey" FOREIGN KEY ("processExecutionId") REFERENCES "process_executions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_sections" ADD CONSTRAINT "survey_sections_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_sections" ADD CONSTRAINT "survey_sections_catalogVersionId_fkey" FOREIGN KEY ("catalogVersionId") REFERENCES "catalog_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Restricción: solo las secciones de proceso tienen referencias de ejecución, plantilla y catálogo
ALTER TABLE "survey_sections"
ADD CONSTRAINT "survey_sections_process_fields_check"
CHECK (
  (
    "kind" = 'PROCESS'
    AND "processExecutionId" IS NOT NULL
    AND "processType" IS NOT NULL
    AND "templateVersionId" IS NOT NULL
    AND "catalogVersionId" IS NOT NULL
  )
  OR (
    "kind" <> 'PROCESS'
    AND "processExecutionId" IS NULL
    AND "processType" IS NULL
    AND "templateVersionId" IS NULL
    AND "catalogVersionId" IS NULL
  )
);
