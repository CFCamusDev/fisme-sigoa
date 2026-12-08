-- CreateTable
CREATE TABLE "indicator_results" (
    "id" TEXT NOT NULL,
    "measurementId" TEXT NOT NULL,
    "indicatorId" TEXT NOT NULL,
    "achievedCount" INTEGER NOT NULL,
    "notAchievedCount" INTEGER NOT NULL,
    "evaluatedCount" INTEGER NOT NULL,
    "percentage" DECIMAL(5,2),
    "threshold" DECIMAL(4,2) NOT NULL,
    "target" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "indicator_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "indicator_results_indicatorId_idx" ON "indicator_results"("indicatorId");

-- CreateIndex
CREATE UNIQUE INDEX "indicator_results_measurementId_indicatorId_key" ON "indicator_results"("measurementId", "indicatorId");

-- AddForeignKey
ALTER TABLE "indicator_results" ADD CONSTRAINT "indicator_results_measurementId_fkey" FOREIGN KEY ("measurementId") REFERENCES "course_measurements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicator_results" ADD CONSTRAINT "indicator_results_indicatorId_fkey" FOREIGN KEY ("indicatorId") REFERENCES "indicators"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
