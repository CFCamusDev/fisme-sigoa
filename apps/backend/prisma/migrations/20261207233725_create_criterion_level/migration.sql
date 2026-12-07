-- CreateTable
CREATE TABLE "criterion_levels" (
    "id" TEXT NOT NULL,
    "criterionId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "descriptor" TEXT NOT NULL DEFAULT '',
    "score" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "criterion_levels_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "criterion_levels_criterionId_order_key" ON "criterion_levels"("criterionId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "criterion_levels_criterionId_label_key" ON "criterion_levels"("criterionId", "label");

-- AddForeignKey
ALTER TABLE "criterion_levels" ADD CONSTRAINT "criterion_levels_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "instrument_criteria"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "criterion_levels"
ADD CONSTRAINT "criterion_levels_score_range_check" CHECK ("score" BETWEEN 0 AND 100),
ADD CONSTRAINT "criterion_levels_order_min_check" CHECK ("order" >= 1),
ADD CONSTRAINT "criterion_levels_label_non_empty_check" CHECK (char_length(btrim("label")) > 0 AND char_length("label") <= 60),
ADD CONSTRAINT "criterion_levels_descriptor_length_check" CHECK (char_length("descriptor") <= 500);
