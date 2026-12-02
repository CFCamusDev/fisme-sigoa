-- CreateTable
CREATE TABLE "survey_session_links" (
    "id" TEXT NOT NULL,
    "surveyId" TEXT NOT NULL,
    "tokenHash" TEXT,
    "enabledAt" TIMESTAMP(3),
    "enabledBy" TEXT,
    "disabledAt" TIMESTAMP(3),
    "disabledBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "survey_session_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "survey_session_links_surveyId_key" ON "survey_session_links"("surveyId");

-- CreateIndex
CREATE UNIQUE INDEX "survey_session_links_tokenHash_key" ON "survey_session_links"("tokenHash");

-- AddForeignKey
ALTER TABLE "survey_session_links" ADD CONSTRAINT "survey_session_links_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "surveys"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
