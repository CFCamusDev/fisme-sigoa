-- CreateEnum
CREATE TYPE "EvidenceKind" AS ENUM ('PHOTO', 'SCREENSHOT', 'PDF');

-- CreateTable
CREATE TABLE "evidences" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "kind" "EvidenceKind" NOT NULL,
    "storedFileId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "evidences_storedFileId_key" ON "evidences"("storedFileId");

-- CreateIndex
CREATE INDEX "evidences_sessionId_createdAt_idx" ON "evidences"("sessionId", "createdAt");

-- AddForeignKey
ALTER TABLE "evidences" ADD CONSTRAINT "evidences_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidences" ADD CONSTRAINT "evidences_storedFileId_fkey" FOREIGN KEY ("storedFileId") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
