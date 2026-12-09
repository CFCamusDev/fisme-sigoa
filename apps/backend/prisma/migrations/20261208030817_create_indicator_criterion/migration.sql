-- CreateTable
CREATE TABLE "indicator_criteria" (
    "indicatorId" TEXT NOT NULL,
    "criterionId" TEXT NOT NULL,

    CONSTRAINT "indicator_criteria_pkey" PRIMARY KEY ("indicatorId","criterionId")
);

-- CreateIndex
CREATE INDEX "indicator_criteria_indicatorId_idx" ON "indicator_criteria"("indicatorId");

-- CreateIndex
CREATE UNIQUE INDEX "indicator_criteria_criterionId_key" ON "indicator_criteria"("criterionId");

-- AddForeignKey
ALTER TABLE "indicator_criteria" ADD CONSTRAINT "indicator_criteria_indicatorId_fkey" FOREIGN KEY ("indicatorId") REFERENCES "indicators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicator_criteria" ADD CONSTRAINT "indicator_criteria_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "instrument_criteria"("id") ON DELETE CASCADE ON UPDATE CASCADE;
