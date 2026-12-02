-- CreateTable
CREATE TABLE "response_items" (
    "id" TEXT NOT NULL,
    "responseId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "scaleLevelId" TEXT,
    "value" INTEGER,
    "openText" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "response_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "response_items_questionId_idx" ON "response_items"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "response_items_responseId_questionId_key" ON "response_items"("responseId", "questionId");

-- AddForeignKey
ALTER TABLE "response_items" ADD CONSTRAINT "response_items_responseId_fkey" FOREIGN KEY ("responseId") REFERENCES "survey_responses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "response_items" ADD CONSTRAINT "response_items_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "survey_questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "response_items" ADD CONSTRAINT "response_items_scaleLevelId_fkey" FOREIGN KEY ("scaleLevelId") REFERENCES "scale_levels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
