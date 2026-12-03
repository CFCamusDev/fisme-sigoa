-- AlterTable
ALTER TABLE "minutes" ADD COLUMN "signedFileId" TEXT,
ADD COLUMN "signedAt" TIMESTAMP(3),
ADD COLUMN "signedBy" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "minutes_signedFileId_key" ON "minutes"("signedFileId");

-- AddForeignKey
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_signedFileId_fkey" FOREIGN KEY ("signedFileId") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
