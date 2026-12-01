-- CreateEnum
CREATE TYPE "SurveyQuestionType" AS ENUM ('RESPONDENT_NAME', 'RESPONDENT_DNI', 'RESPONDENT_POSITION', 'DECLARATION', 'OE', 'AG', 'OPEN');

-- CreateTable
CREATE TABLE "survey_questions" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "type" "SurveyQuestionType" NOT NULL,
    "educationalObjectiveId" TEXT,
    "graduateAttributeId" TEXT,
    "text" TEXT NOT NULL,
    "scaleId" TEXT,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "survey_questions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "survey_questions_sectionId_idx" ON "survey_questions"("sectionId");

-- CreateIndex
CREATE INDEX "survey_questions_educationalObjectiveId_idx" ON "survey_questions"("educationalObjectiveId");

-- CreateIndex
CREATE INDEX "survey_questions_graduateAttributeId_idx" ON "survey_questions"("graduateAttributeId");

-- CreateIndex
CREATE INDEX "survey_questions_scaleId_idx" ON "survey_questions"("scaleId");

-- CreateIndex
CREATE UNIQUE INDEX "survey_questions_sectionId_order_key" ON "survey_questions"("sectionId", "order");

-- AddForeignKey
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "survey_sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_educationalObjectiveId_fkey" FOREIGN KEY ("educationalObjectiveId") REFERENCES "educational_objectives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_graduateAttributeId_fkey" FOREIGN KEY ("graduateAttributeId") REFERENCES "graduate_attributes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_scaleId_fkey" FOREIGN KEY ("scaleId") REFERENCES "response_scales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Restricción: referencia exclusiva de catálogo según tipo de pregunta
ALTER TABLE "survey_questions"
ADD CONSTRAINT "survey_questions_catalog_ref_check"
CHECK (
  (
    "type" = 'OE'
    AND "educationalObjectiveId" IS NOT NULL
    AND "graduateAttributeId" IS NULL
  )
  OR (
    "type" = 'AG'
    AND "educationalObjectiveId" IS NULL
    AND "graduateAttributeId" IS NOT NULL
  )
  OR (
    "type" NOT IN ('OE', 'AG')
    AND "educationalObjectiveId" IS NULL
    AND "graduateAttributeId" IS NULL
  )
);

-- Restricción: solo las preguntas de OE y AG pueden referenciar una escala
ALTER TABLE "survey_questions"
ADD CONSTRAINT "survey_questions_scale_type_check"
CHECK (
  "scaleId" IS NULL OR "type" IN ('OE', 'AG')
);
