-- HU-046 (RF-046): corrección de un acta firmada.
-- Down manual: DROP INDEX "minutes_correction_live_key"; DROP INDEX "minutes_session_active_key";
-- CREATE UNIQUE INDEX "minutes_session_active_key" ON "minutes"("sessionId") WHERE "status" <> 'VOIDED';
-- ALTER TABLE "minutes" DROP COLUMN "correctionReason";

-- AlterTable
ALTER TABLE "minutes" ADD COLUMN "correctionReason" TEXT;

-- Una sola acta vigente por sesión; una corrección en curso (Borrador o En revisión) convive con la
-- original Firmada y entra al índice al quedar Firmada. Prisma no representa índices parciales.
DROP INDEX "minutes_session_active_key";
CREATE UNIQUE INDEX "minutes_session_active_key" ON "minutes"("sessionId")
  WHERE "status" <> 'VOIDED'
    AND NOT ("correctedMinutesId" IS NOT NULL AND "status" IN ('DRAFT', 'IN_REVIEW'));

-- Una sola corrección viva (no anulada) por acta.
CREATE UNIQUE INDEX "minutes_correction_live_key" ON "minutes"("correctedMinutesId")
  WHERE "correctedMinutesId" IS NOT NULL AND "status" <> 'VOIDED';
