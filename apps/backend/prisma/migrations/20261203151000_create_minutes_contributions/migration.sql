-- CreateEnum
CREATE TYPE "MinutesContributionKind" AS ENUM ('OE', 'AG', 'OPEN_QUESTION');

-- CreateTable
CREATE TABLE "minutes_contributions" (
    "id" TEXT NOT NULL,
    "minutesId" TEXT NOT NULL,
    "kind" "MinutesContributionKind" NOT NULL,
    "code" TEXT,
    "heading" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "minutes_contributions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "minutes_contributions_minutesId_idx" ON "minutes_contributions"("minutesId");

-- CreateIndex
CREATE UNIQUE INDEX "minutes_contributions_minutesId_order_key" ON "minutes_contributions"("minutesId", "order");

-- AddForeignKey
ALTER TABLE "minutes_contributions" ADD CONSTRAINT "minutes_contributions_minutesId_fkey" FOREIGN KEY ("minutesId") REFERENCES "minutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

