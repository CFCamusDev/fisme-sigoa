-- AlterTable
ALTER TABLE "surveys"
ADD COLUMN "publishedAt" TIMESTAMP(3),
ADD COLUMN "publishedBy" TEXT,
ADD COLUMN "closedAt" TIMESTAMP(3),
ADD COLUMN "closedBy" TEXT,
ADD COLUMN "closeReason" TEXT;
