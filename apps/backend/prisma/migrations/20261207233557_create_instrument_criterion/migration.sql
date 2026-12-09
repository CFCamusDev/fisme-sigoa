-- CreateTable
CREATE TABLE "instrument_criteria" (
    "id" TEXT NOT NULL,
    "instrumentId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instrument_criteria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "instrument_criteria_instrumentId_order_key" ON "instrument_criteria"("instrumentId", "order");

-- AddForeignKey
ALTER TABLE "instrument_criteria" ADD CONSTRAINT "instrument_criteria_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "instruments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "instrument_criteria"
ADD CONSTRAINT "instrument_criteria_order_min_check" CHECK ("order" >= 1),
ADD CONSTRAINT "instrument_criteria_description_non_empty_check" CHECK (char_length(btrim("description")) > 0 AND char_length("description") <= 500);
