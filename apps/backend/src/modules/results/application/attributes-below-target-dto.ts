import type { AttributeResult } from '../domain/entities/attribute-result.js';
import { evaluateTargetCompliance } from '../domain/policies/target-compliance.js';
import type { ResultsSemester } from '../domain/ports/results-semester-reader.js';

/** AG que no cumple su meta, con el resultado de origen de la acción de mejora (RS-062). */
export interface AttributeBelowTargetDto {
  readonly attributeResultId: string;
  readonly attributeId: string;
  readonly attributeCode: string;
  readonly attributeName: string;
  readonly combinedAchievement: number;
  readonly target: number;
  /** Puntos porcentuales que faltan para la meta. */
  readonly shortfall: number;
  readonly incomplete: boolean;
}

/** AG bajo la meta de la versión vigente; `version` es 0 si el semestre aún no tiene resultados. */
export interface AttributesBelowTargetDto {
  readonly semesterCode: string;
  readonly version: number;
  readonly closed: boolean;
  readonly items: readonly AttributeBelowTargetDto[];
}

export function buildAttributesBelowTargetDto(
  semester: ResultsSemester,
  rows: readonly AttributeResult[],
): AttributesBelowTargetDto {
  const items = rows.flatMap((row) => {
    const compliance = evaluateTargetCompliance({
      combined: row.combinedAchievement,
      target: row.target,
    });
    if (compliance.meetsTarget) {
      return [];
    }
    return [
      {
        attributeResultId: row.id,
        attributeId: row.attributeId,
        attributeCode: row.attributeCode,
        attributeName: row.attributeName,
        combinedAchievement: row.combinedAchievement,
        target: row.target,
        shortfall: compliance.shortfall,
        incomplete: row.incomplete,
      },
    ];
  });

  return {
    semesterCode: semester.code,
    version: rows[0]?.version ?? 0,
    closed: semester.closed,
    items,
  };
}
