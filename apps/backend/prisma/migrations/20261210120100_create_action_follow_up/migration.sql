-- AlterTable
ALTER TABLE "improvement_actions" ADD COLUMN "startedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "action_follow_ups" (
    "id" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "progressPercent" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "action_follow_ups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "action_follow_up_evidences" (
    "id" TEXT NOT NULL,
    "followUpId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "action_follow_up_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "action_follow_ups_actionId_createdAt_idx" ON "action_follow_ups"("actionId", "createdAt");

-- CreateIndex
CREATE INDEX "action_follow_up_evidences_followUpId_idx" ON "action_follow_up_evidences"("followUpId");

-- AddForeignKey
ALTER TABLE "action_follow_ups" ADD CONSTRAINT "action_follow_ups_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "improvement_actions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "action_follow_up_evidences" ADD CONSTRAINT "action_follow_up_evidences_followUpId_fkey" FOREIGN KEY ("followUpId") REFERENCES "action_follow_ups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Avance entre 0 y 100 (RF-066)
ALTER TABLE "action_follow_ups" ADD CONSTRAINT "action_follow_ups_progress_check" CHECK ("progressPercent" BETWEEN 0 AND 100);

-- Una acción En ejecución siempre registra su fecha de inicio (RF-066, CA1)
ALTER TABLE "improvement_actions" ADD CONSTRAINT "improvement_actions_started_check" CHECK ("status" <> 'IN_PROGRESS' OR "startedAt" IS NOT NULL);
