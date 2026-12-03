-- CreateEnum
CREATE TYPE "MinutesStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'SIGNED', 'VOIDED');

-- CreateTable
CREATE TABLE "minutes" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "status" "MinutesStatus" NOT NULL DEFAULT 'DRAFT',
    "templateVersionId" TEXT NOT NULL,
    "contentSchemaVersion" INTEGER NOT NULL DEFAULT 1,
    "content" JSONB NOT NULL,
    "correctedMinutesId" TEXT,
    "createdBy" TEXT NOT NULL,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "minutes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "minutes_sequences" (
    "programId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "lastNumber" INTEGER NOT NULL,

    CONSTRAINT "minutes_sequences_pkey" PRIMARY KEY ("programId","year")
);

-- CreateIndex
CREATE INDEX "minutes_sessionId_idx" ON "minutes"("sessionId");

-- CreateIndex
CREATE INDEX "minutes_templateVersionId_idx" ON "minutes"("templateVersionId");

-- CreateIndex
CREATE INDEX "minutes_correctedMinutesId_idx" ON "minutes"("correctedMinutesId");

-- CreateIndex
CREATE UNIQUE INDEX "minutes_programId_year_sequence_key" ON "minutes"("programId", "year", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "minutes_programId_number_key" ON "minutes"("programId", "number");

-- AddForeignKey
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_templateVersionId_fkey" FOREIGN KEY ("templateVersionId") REFERENCES "template_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "minutes" ADD CONSTRAINT "minutes_correctedMinutesId_fkey" FOREIGN KEY ("correctedMinutesId") REFERENCES "minutes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "minutes_sequences" ADD CONSTRAINT "minutes_sequences_programId_fkey" FOREIGN KEY ("programId") REFERENCES "programs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Una sola acta vigente (no anulada) por sesión (HU-042, D4). Prisma no representa índices parciales.
CREATE UNIQUE INDEX "minutes_session_active_key" ON "minutes"("sessionId") WHERE "status" <> 'VOIDED';
