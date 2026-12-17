-- CreateEnum
CREATE TYPE "ImprovementActionSourceType" AS ENUM ('ATTRIBUTE_RESULT', 'MINUTES');

-- CreateEnum
CREATE TYPE "ImprovementActionStatus" AS ENUM ('IDENTIFIED');

-- CreateTable
CREATE TABLE "improvement_action_sequences" (
    "programId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "lastNumber" INTEGER NOT NULL,

    CONSTRAINT "improvement_action_sequences_pkey" PRIMARY KEY ("programId","year")
);

-- CreateTable
CREATE TABLE "improvement_actions" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "sourceType" "ImprovementActionSourceType" NOT NULL,
    "attributeResultId" TEXT,
    "minutesId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "deadline" DATE NOT NULL,
    "resources" TEXT NOT NULL,
    "goals" TEXT NOT NULL,
    "responsibleMemberId" TEXT NOT NULL,
    "status" "ImprovementActionStatus" NOT NULL DEFAULT 'IDENTIFIED',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "improvement_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "improvement_action_attributes" (
    "actionId" TEXT NOT NULL,
    "attributeId" TEXT NOT NULL,

    CONSTRAINT "improvement_action_attributes_pkey" PRIMARY KEY ("actionId","attributeId")
);

-- CreateTable
CREATE TABLE "improvement_action_objectives" (
    "actionId" TEXT NOT NULL,
    "objectiveId" TEXT NOT NULL,

    CONSTRAINT "improvement_action_objectives_pkey" PRIMARY KEY ("actionId","objectiveId")
);

-- CreateIndex
CREATE INDEX "improvement_actions_programId_year_idx" ON "improvement_actions"("programId", "year");

-- CreateIndex
CREATE INDEX "improvement_actions_attributeResultId_idx" ON "improvement_actions"("attributeResultId");

-- CreateIndex
CREATE INDEX "improvement_actions_minutesId_idx" ON "improvement_actions"("minutesId");

-- CreateIndex
CREATE INDEX "improvement_actions_responsibleMemberId_idx" ON "improvement_actions"("responsibleMemberId");

-- CreateIndex
CREATE INDEX "improvement_actions_status_idx" ON "improvement_actions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "improvement_actions_programId_year_sequence_key" ON "improvement_actions"("programId", "year", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "improvement_actions_programId_code_key" ON "improvement_actions"("programId", "code");

-- CreateIndex
CREATE INDEX "improvement_action_attributes_attributeId_idx" ON "improvement_action_attributes"("attributeId");

-- CreateIndex
CREATE INDEX "improvement_action_objectives_objectiveId_idx" ON "improvement_action_objectives"("objectiveId");

-- AddForeignKey
ALTER TABLE "improvement_action_sequences" ADD CONSTRAINT "improvement_action_sequences_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_actions" ADD CONSTRAINT "improvement_actions_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_actions" ADD CONSTRAINT "improvement_actions_attributeResultId_fkey" FOREIGN KEY ("attributeResultId") REFERENCES "attribute_results"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_actions" ADD CONSTRAINT "improvement_actions_minutesId_fkey" FOREIGN KEY ("minutesId") REFERENCES "minutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_actions" ADD CONSTRAINT "improvement_actions_responsibleMemberId_fkey" FOREIGN KEY ("responsibleMemberId") REFERENCES "committee_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_action_attributes" ADD CONSTRAINT "improvement_action_attributes_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "improvement_actions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_action_attributes" ADD CONSTRAINT "improvement_action_attributes_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "graduate_attributes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_action_objectives" ADD CONSTRAINT "improvement_action_objectives_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "improvement_actions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "improvement_action_objectives" ADD CONSTRAINT "improvement_action_objectives_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "educational_objectives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- El origen debe coincidir con su tipo: un resultado de AG o un acta, nunca ambos ni ninguno (RN-090).
ALTER TABLE "improvement_actions" ADD CONSTRAINT "improvement_actions_source_check" CHECK (
    ("sourceType" = 'ATTRIBUTE_RESULT' AND "attributeResultId" IS NOT NULL AND "minutesId" IS NULL)
    OR ("sourceType" = 'MINUTES' AND "minutesId" IS NOT NULL AND "attributeResultId" IS NULL)
);
