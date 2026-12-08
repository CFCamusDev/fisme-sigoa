-- CreateEnum
CREATE TYPE "IndicatorCalculationMode" AS ENUM ('SUM', 'AVERAGE');

-- CreateTable
CREATE TABLE "indicators" (
    "id" TEXT NOT NULL,
    "instrumentId" TEXT NOT NULL,
    "attributeId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "calculationMode" "IndicatorCalculationMode" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "indicators_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "indicators_attributeId_idx" ON "indicators"("attributeId");

-- CreateIndex
CREATE UNIQUE INDEX "indicators_instrumentId_code_key" ON "indicators"("instrumentId", "code");

-- AddForeignKey
ALTER TABLE "indicators" ADD CONSTRAINT "indicators_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "instruments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "indicators" ADD CONSTRAINT "indicators_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "graduate_attributes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "indicators"
ADD CONSTRAINT "indicators_code_format_check" CHECK ("code" ~ '^ID[0-9]{2}$');
