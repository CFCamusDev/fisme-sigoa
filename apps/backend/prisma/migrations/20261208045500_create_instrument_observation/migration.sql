-- CreateTable
CREATE TABLE "instrument_observations" (
    "id" TEXT NOT NULL,
    "instrumentId" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "observedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "instrument_observations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "instrument_observations_instrumentId_createdAt_idx" ON "instrument_observations"("instrumentId", "createdAt");

-- AddForeignKey
ALTER TABLE "instrument_observations" ADD CONSTRAINT "instrument_observations_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "instruments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "instrument_observations"
ADD CONSTRAINT "instrument_observations_comment_non_empty_check" CHECK (btrim("comment") <> '');
