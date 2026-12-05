-- CreateEnum
CREATE TYPE "ResponseChannel" AS ENUM ('INVITATION', 'SESSION_LINK');

-- CreateTable
CREATE TABLE "survey_responses" (
    "id" TEXT NOT NULL,
    "surveyId" TEXT NOT NULL,
    "listMemberId" TEXT NOT NULL,
    "channel" "ResponseChannel" NOT NULL,
    "invitationId" TEXT,
    "respondentName" TEXT,
    "respondentPosition" TEXT,
    "declarationAccepted" BOOLEAN NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "survey_responses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "survey_responses_invitationId_key" ON "survey_responses"("invitationId");

-- CreateIndex
CREATE INDEX "survey_responses_surveyId_idx" ON "survey_responses"("surveyId");

-- CreateIndex
CREATE INDEX "survey_responses_listMemberId_idx" ON "survey_responses"("listMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "survey_responses_surveyId_listMemberId_key" ON "survey_responses"("surveyId", "listMemberId");

-- AddForeignKey
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "surveys"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_listMemberId_fkey" FOREIGN KEY ("listMemberId") REFERENCES "stakeholder_list_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "invitations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
