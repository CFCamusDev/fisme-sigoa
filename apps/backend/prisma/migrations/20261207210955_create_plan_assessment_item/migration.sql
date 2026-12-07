-- CreateTable
CREATE TABLE "plan_assessment_items" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "attributeId" TEXT NOT NULL,
    "measurementType" "MeasurementType" NOT NULL,
    "focus" TEXT NOT NULL,
    "weight" INTEGER NOT NULL,
    "method" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "responsible" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plan_assessment_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_assessment_item_courses" (
    "itemId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,

    CONSTRAINT "plan_assessment_item_courses_pkey" PRIMARY KEY ("itemId","courseId")
);

-- CreateIndex
CREATE INDEX "plan_assessment_items_attributeId_idx" ON "plan_assessment_items"("attributeId");

-- CreateIndex
CREATE UNIQUE INDEX "plan_assessment_items_planId_attributeId_measurementType_key" ON "plan_assessment_items"("planId", "attributeId", "measurementType");

-- CreateIndex
CREATE INDEX "plan_assessment_item_courses_courseId_idx" ON "plan_assessment_item_courses"("courseId");

-- AddForeignKey
ALTER TABLE "plan_assessment_items" ADD CONSTRAINT "plan_assessment_items_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plan_assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_assessment_items" ADD CONSTRAINT "plan_assessment_items_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "graduate_attributes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_assessment_item_courses" ADD CONSTRAINT "plan_assessment_item_courses_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "plan_assessment_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_assessment_item_courses" ADD CONSTRAINT "plan_assessment_item_courses_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "plan_assessment_items"
ADD CONSTRAINT "plan_assessment_items_weight_range_check" CHECK ("weight" BETWEEN 0 AND 100),
ADD CONSTRAINT "plan_assessment_items_target_range_check" CHECK ("target" BETWEEN 0 AND 100),
ADD CONSTRAINT "plan_assessment_items_non_empty_texts_check" CHECK (
  char_length(btrim("focus")) > 0
  AND char_length(btrim("method")) > 0
  AND char_length(btrim("evidence")) > 0
  AND char_length(btrim("responsible")) > 0
  AND char_length(btrim("frequency")) > 0
);
