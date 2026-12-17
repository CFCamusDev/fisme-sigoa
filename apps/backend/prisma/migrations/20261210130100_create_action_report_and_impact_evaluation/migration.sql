-- CreateTable
CREATE TABLE "action_reports" (
    "id" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "results" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "action_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_report_evidences" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "action_report_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_impact_evaluations" (
    "id" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "assessment" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "action_impact_evaluations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "action_reports_actionId_key" ON "action_reports"("actionId");

-- CreateIndex
CREATE INDEX "action_report_evidences_reportId_idx" ON "action_report_evidences"("reportId");

-- CreateIndex
CREATE UNIQUE INDEX "action_impact_evaluations_actionId_key" ON "action_impact_evaluations"("actionId");

-- AddForeignKey
ALTER TABLE "action_reports" ADD CONSTRAINT "action_reports_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "improvement_actions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_report_evidences" ADD CONSTRAINT "action_report_evidences_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "action_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_impact_evaluations" ADD CONSTRAINT "action_impact_evaluations_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "improvement_actions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
