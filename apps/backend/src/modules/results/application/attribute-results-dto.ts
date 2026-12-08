import type {
  AttributeResult,
  AttributeResultSnapshot,
} from '../domain/entities/attribute-result.js';
import type { ResultsSemester } from '../domain/ports/results-semester-reader.js';

export interface AttributeResultDto {
  readonly attributeId: string;
  readonly attributeCode: string;
  readonly attributeName: string;
  readonly directAchievement: number | null;
  readonly indirectAchievement: number | null;
  readonly combinedAchievement: number;
  readonly target: number;
  readonly meetsTarget: boolean;
  /** RS-061: falta una de las dos mediciones («medición incompleta»). */
  readonly incomplete: boolean;
  readonly parametersSnapshot: AttributeResultSnapshot;
}

/** Resultados vigentes de un semestre; `version` es 0 mientras no haya datos para calcular. */
export interface AttributeResultsDto {
  readonly semesterCode: string;
  readonly version: number;
  /** D9: la medición directa del semestre está cerrada y los resultados no se recalculan. */
  readonly closed: boolean;
  readonly calculatedAt: string | null;
  readonly calculatedBy: string | null;
  readonly results: readonly AttributeResultDto[];
}

export function buildAttributeResultsDto(
  semester: ResultsSemester,
  rows: readonly AttributeResult[],
): AttributeResultsDto {
  const first = rows[0];
  return {
    semesterCode: semester.code,
    version: first?.version ?? 0,
    closed: semester.closed,
    calculatedAt: first ? first.calculatedAt.toISOString() : null,
    calculatedBy: first?.calculatedBy ?? null,
    results: rows.map((row) => ({
      attributeId: row.attributeId,
      attributeCode: row.attributeCode,
      attributeName: row.attributeName,
      directAchievement: row.directAchievement,
      indirectAchievement: row.indirectAchievement,
      combinedAchievement: row.combinedAchievement,
      target: row.target,
      meetsTarget: row.meetsTarget,
      incomplete: row.incomplete,
      parametersSnapshot: row.parametersSnapshot,
    })),
  };
}

/** Resumen auditable de una versión (sin datos personales). */
export function summarizeAttributeResults(result: AttributeResultsDto) {
  return {
    semesterCode: result.semesterCode,
    version: result.version,
    results: result.results.map((row) => ({
      attributeCode: row.attributeCode,
      direct: row.directAchievement,
      indirect: row.indirectAchievement,
      combined: row.combinedAchievement,
      target: row.target,
      meetsTarget: row.meetsTarget,
      incomplete: row.incomplete,
    })),
  };
}
