-- CreateTable
CREATE TABLE "minutes_evidences" (
    "id" TEXT NOT NULL,
    "minutesId" TEXT NOT NULL,
    "evidenceId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "minutes_evidences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "minutes_evidences_evidenceId_idx" ON "minutes_evidences"("evidenceId");

-- CreateIndex
CREATE UNIQUE INDEX "minutes_evidences_minutesId_evidenceId_key" ON "minutes_evidences"("minutesId", "evidenceId");

-- CreateIndex
CREATE UNIQUE INDEX "minutes_evidences_minutesId_order_key" ON "minutes_evidences"("minutesId", "order");

-- AddForeignKey
ALTER TABLE "minutes_evidences" ADD CONSTRAINT "minutes_evidences_minutesId_fkey" FOREIGN KEY ("minutesId") REFERENCES "minutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "minutes_evidences" ADD CONSTRAINT "minutes_evidences_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "evidences"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
