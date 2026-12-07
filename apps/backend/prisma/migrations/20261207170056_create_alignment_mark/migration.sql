-- CreateTable
CREATE TABLE "alignment_marks" (
    "id" TEXT NOT NULL,
    "matrixId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "attributeId" TEXT NOT NULL,
    "mark" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alignment_marks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "alignment_marks_courseId_idx" ON "alignment_marks"("courseId");

-- CreateIndex
CREATE INDEX "alignment_marks_attributeId_idx" ON "alignment_marks"("attributeId");

-- CreateIndex
CREATE UNIQUE INDEX "alignment_marks_matrixId_courseId_attributeId_key" ON "alignment_marks"("matrixId", "courseId", "attributeId");

-- AddForeignKey
ALTER TABLE "alignment_marks" ADD CONSTRAINT "alignment_marks_matrixId_fkey" FOREIGN KEY ("matrixId") REFERENCES "alignment_matrices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alignment_marks" ADD CONSTRAINT "alignment_marks_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alignment_marks" ADD CONSTRAINT "alignment_marks_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "graduate_attributes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraint
ALTER TABLE "alignment_marks" ADD CONSTRAINT "alignment_marks_mark_check" CHECK (char_length("mark") BETWEEN 1 AND 20);

-- Down manual:
-- DROP TABLE IF EXISTS "alignment_marks";
