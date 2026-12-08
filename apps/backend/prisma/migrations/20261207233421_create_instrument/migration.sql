-- CreateEnum
CREATE TYPE "InstrumentType" AS ENUM ('RUBRIC', 'CHECKLIST', 'OBSERVATION_GUIDE');

-- CreateEnum
CREATE TYPE "InstrumentStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'RETURNED', 'APPROVED', 'OBSOLETE');

-- CreateTable
CREATE TABLE "instruments" (
    "id" TEXT NOT NULL,
    "courseOfferingId" TEXT,
    "exampleCode" TEXT,
    "type" "InstrumentType" NOT NULL,
    "title" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "InstrumentStatus" NOT NULL DEFAULT 'DRAFT',
    "maxScore" INTEGER NOT NULL DEFAULT 0,
    "sourceInstrumentId" TEXT,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instruments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "instruments_exampleCode_key" ON "instruments"("exampleCode");

-- CreateIndex
CREATE INDEX "instruments_courseOfferingId_type_idx" ON "instruments"("courseOfferingId", "type");

-- CreateIndex
CREATE INDEX "instruments_sourceInstrumentId_idx" ON "instruments"("sourceInstrumentId");

-- CreateIndex
CREATE UNIQUE INDEX "instruments_courseOfferingId_title_version_key" ON "instruments"("courseOfferingId", "title", "version");

-- AddForeignKey
ALTER TABLE "instruments" ADD CONSTRAINT "instruments_courseOfferingId_fkey" FOREIGN KEY ("courseOfferingId") REFERENCES "course_offerings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instruments" ADD CONSTRAINT "instruments_sourceInstrumentId_fkey" FOREIGN KEY ("sourceInstrumentId") REFERENCES "instruments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "instruments"
ADD CONSTRAINT "instruments_max_score_non_negative_check" CHECK ("maxScore" >= 0),
ADD CONSTRAINT "instruments_version_min_check" CHECK ("version" >= 1),
ADD CONSTRAINT "instruments_title_non_empty_check" CHECK (char_length(btrim("title")) > 0 AND char_length("title") <= 120),
ADD CONSTRAINT "instruments_example_code_exclusivity_check" CHECK (("courseOfferingId" IS NULL) = ("exampleCode" IS NOT NULL)),
ADD CONSTRAINT "instruments_example_approved_check" CHECK ("courseOfferingId" IS NOT NULL OR "status" = 'APPROVED'),
ADD CONSTRAINT "instruments_created_by_example_check" CHECK (("courseOfferingId" IS NOT NULL) = ("createdBy" IS NOT NULL));
