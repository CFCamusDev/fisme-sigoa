-- CreateTable
CREATE TABLE "attribute_results" (
    "id" TEXT NOT NULL,
    "semesterId" TEXT NOT NULL,
    "attributeId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "supersedesId" TEXT,
    "directAchievement" DECIMAL(5,2),
    "indirectAchievement" DECIMAL(5,2),
    "combinedAchievement" DECIMAL(5,2) NOT NULL,
    "target" INTEGER NOT NULL,
    "meetsTarget" BOOLEAN NOT NULL,
    "incomplete" BOOLEAN NOT NULL,
    "parametersSnapshot" JSONB NOT NULL,
    "calculatedBy" TEXT NOT NULL,
    "calculatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attribute_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "attribute_results_supersedesId_key" ON "attribute_results"("supersedesId");

-- CreateIndex
CREATE INDEX "attribute_results_semesterId_version_idx" ON "attribute_results"("semesterId", "version");

-- CreateIndex
CREATE INDEX "attribute_results_attributeId_idx" ON "attribute_results"("attributeId");

-- CreateIndex
CREATE UNIQUE INDEX "attribute_results_semesterId_attributeId_version_key" ON "attribute_results"("semesterId", "attributeId", "version");

-- AddForeignKey
ALTER TABLE "attribute_results" ADD CONSTRAINT "attribute_results_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "semesters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attribute_results" ADD CONSTRAINT "attribute_results_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "graduate_attributes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attribute_results" ADD CONSTRAINT "attribute_results_supersedesId_fkey" FOREIGN KEY ("supersedesId") REFERENCES "attribute_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
