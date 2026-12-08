-- CreateTable
CREATE TABLE "criterion_scores" (
    "recordId" TEXT NOT NULL,
    "criterionId" TEXT NOT NULL,
    "levelId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "criterion_scores_pkey" PRIMARY KEY ("recordId","criterionId")
);

-- CreateIndex
CREATE INDEX "criterion_scores_criterionId_idx" ON "criterion_scores"("criterionId");

-- CreateIndex
CREATE INDEX "criterion_scores_levelId_idx" ON "criterion_scores"("levelId");

-- AddForeignKey
ALTER TABLE "criterion_scores" ADD CONSTRAINT "criterion_scores_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "student_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_scores" ADD CONSTRAINT "criterion_scores_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "instrument_criteria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "criterion_scores" ADD CONSTRAINT "criterion_scores_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "criterion_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "criterion_scores" ADD CONSTRAINT "criterion_scores_score_non_negative_check" CHECK ("score" >= 0);
