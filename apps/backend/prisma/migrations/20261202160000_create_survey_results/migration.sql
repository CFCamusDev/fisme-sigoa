-- CreateTable
CREATE TABLE "survey_results" (
    "id" TEXT NOT NULL,
    "surveyId" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "totalRespondents" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "parametersSnapshot" JSONB NOT NULL,
    "calculatedBy" TEXT NOT NULL,
    "calculatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "survey_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "survey_results_surveyId_key" ON "survey_results"("surveyId");

-- AddForeignKey
ALTER TABLE "survey_results" ADD CONSTRAINT "survey_results_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "surveys"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
