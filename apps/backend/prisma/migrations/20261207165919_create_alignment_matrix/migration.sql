-- CreateTable
CREATE TABLE "alignment_matrices" (
    "id" TEXT NOT NULL,
    "studyPlanId" TEXT NOT NULL,
    "catalogVersionId" TEXT NOT NULL,
    "markScale" JSONB NOT NULL DEFAULT '["X"]',
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "alignment_matrices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "alignment_matrices_catalogVersionId_idx" ON "alignment_matrices"("catalogVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "alignment_matrices_studyPlanId_catalogVersionId_key" ON "alignment_matrices"("studyPlanId", "catalogVersionId");

-- AddForeignKey
ALTER TABLE "alignment_matrices" ADD CONSTRAINT "alignment_matrices_studyPlanId_fkey" FOREIGN KEY ("studyPlanId") REFERENCES "study_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alignment_matrices" ADD CONSTRAINT "alignment_matrices_catalogVersionId_fkey" FOREIGN KEY ("catalogVersionId") REFERENCES "catalog_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraint
ALTER TABLE "alignment_matrices" ADD CONSTRAINT "alignment_matrices_markScale_check" CHECK (jsonb_typeof("markScale") = 'array' AND jsonb_array_length("markScale") BETWEEN 1 AND 6);

-- Down manual:
-- DROP TABLE IF EXISTS "alignment_matrices";
