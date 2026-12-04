import {
  isEvidenceFrozen,
  type EvidenceMinutesLink,
  type SessionEvidenceFreezeChecker,
} from './modules/sessions/index.js';
import type { DbProvider } from './shared/prisma/prisma-unit-of-work.js';

/**
 * Adaptador de composición que consulta los vínculos de `minutes_evidences` usando el cliente
 * transaccional del `DbProvider` para saber si una evidencia está congelada en un acta en
 * revisión o firmada, y liberar los vínculos de actas anuladas antes del borrado (HU-093, D4).
 */
export function createSessionEvidenceFreezeChecker(
  dbProvider: DbProvider,
): SessionEvidenceFreezeChecker {
  return {
    async findFrozenIds(evidenceIds) {
      if (evidenceIds.length === 0) {
        return new Set();
      }
      const rows = await dbProvider.get().minutesEvidence.findMany({
        where: { evidenceId: { in: [...evidenceIds] } },
        select: {
          evidenceId: true,
          minutes: { select: { status: true } },
        },
      });
      const byEvidence = new Map<string, EvidenceMinutesLink[]>();
      for (const row of rows) {
        const list = byEvidence.get(row.evidenceId) ?? [];
        list.push({ minutesStatus: row.minutes.status });
        byEvidence.set(row.evidenceId, list);
      }
      const frozenIds = new Set<string>();
      for (const [evidenceId, links] of byEvidence) {
        if (isEvidenceFrozen(links)) {
          frozenIds.add(evidenceId);
        }
      }
      return frozenIds;
    },

    async releaseVoidedLinks(evidenceId) {
      await dbProvider.get().minutesEvidence.deleteMany({
        where: {
          evidenceId,
          minutes: { status: 'VOIDED' },
        },
      });
    },
  };
}
