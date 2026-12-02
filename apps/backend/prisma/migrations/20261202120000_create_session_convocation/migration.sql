-- CreateEnum
CREATE TYPE "ConvocationKind" AS ENUM ('CONVOCATION', 'UPDATE');

-- CreateEnum
CREATE TYPE "ConvocationRecipientStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "session_convocations" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "kind" "ConvocationKind" NOT NULL,
    "message" TEXT,
    "snapshotDate" DATE NOT NULL,
    "snapshotStartTime" TEXT NOT NULL,
    "snapshotModality" "SessionModality" NOT NULL,
    "snapshotMeetingUrl" TEXT,
    "withoutEmailCount" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "session_convocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_convocation_recipients" (
    "id" TEXT NOT NULL,
    "convocationId" TEXT NOT NULL,
    "listMemberId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "status" "ConvocationRecipientStatus" NOT NULL DEFAULT 'PENDING',
    "failureReason" TEXT,
    "sentAt" TIMESTAMP(3),
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "claimedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "session_convocation_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "session_convocations_sessionId_createdAt_idx" ON "session_convocations"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "session_convocation_recipients_convocationId_status_idx" ON "session_convocation_recipients"("convocationId", "status");

-- CreateIndex
CREATE INDEX "session_convocation_recipients_listMemberId_idx" ON "session_convocation_recipients"("listMemberId");

-- CreateIndex
CREATE UNIQUE INDEX "session_convocation_recipients_convocationId_listMemberId_key" ON "session_convocation_recipients"("convocationId", "listMemberId");

-- AddForeignKey
ALTER TABLE "session_convocations" ADD CONSTRAINT "session_convocations_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_convocation_recipients" ADD CONSTRAINT "session_convocation_recipients_convocationId_fkey" FOREIGN KEY ("convocationId") REFERENCES "session_convocations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_convocation_recipients" ADD CONSTRAINT "session_convocation_recipients_listMemberId_fkey" FOREIGN KEY ("listMemberId") REFERENCES "stakeholder_list_members"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
