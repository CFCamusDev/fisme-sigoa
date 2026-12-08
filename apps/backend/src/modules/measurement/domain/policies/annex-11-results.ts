import { Annex11InconsistentRecordError } from '../errors/measurement-errors.js';
import type { StudentRecordStatus } from '../entities/student-record.js';

export interface Annex11IndicatorInput {
  readonly indicatorId: string;
  readonly code: string;
}

export interface Annex11StudentIndicatorInput {
  readonly indicatorId: string;
  readonly achieved: boolean | null;
}

export interface Annex11StudentInput {
  readonly studentId: string;
  readonly status: StudentRecordStatus;
  readonly indicators: readonly Annex11StudentIndicatorInput[];
}

export interface CalculateAnnex11ResultsInput {
  readonly indicators: readonly Annex11IndicatorInput[];
  readonly students: readonly Annex11StudentInput[];
  readonly threshold: number;
  readonly target: number;
}

export interface Annex11IndicatorResult {
  readonly indicatorId: string;
  readonly code: string;
  readonly achievedCount: number;
  readonly notAchievedCount: number;
  readonly evaluatedCount: number;
  readonly percentage: number | null;
  readonly threshold: number;
  readonly target: number;
}

/**
 * Porcentaje de logro = logrados / evaluados × 100, con aritmética entera y redondeo
 * mitad hacia arriba a 2 decimales (RN-078). Nulo si no hay evaluados.
 */
export function calculateAchievementPercentage(achieved: number, evaluated: number): number | null {
  if (evaluated === 0) {
    return null;
  }
  return Math.floor((achieved * 20000 + evaluated) / (2 * evaluated)) / 100;
}

/**
 * Procesa la medición por indicador para el Anexo 11: los estudiantes «No evaluado» no suman en
 * el total (RN-077) y un registro pendiente en una medición revisada es una inconsistencia.
 */
export function calculateAnnex11Results(
  input: CalculateAnnex11ResultsInput,
): Annex11IndicatorResult[] {
  const counts = new Map<string, { achieved: number; notAchieved: number }>();
  for (const indicator of input.indicators) {
    counts.set(indicator.indicatorId, { achieved: 0, notAchieved: 0 });
  }

  for (const student of input.students) {
    if (student.status === 'PENDING') {
      throw new Annex11InconsistentRecordError(
        `el estudiante «${student.studentId}» sigue pendiente.`,
      );
    }
    if (student.status === 'NOT_EVALUATED') {
      continue;
    }

    const byIndicator = new Map(student.indicators.map((item) => [item.indicatorId, item]));
    for (const indicator of input.indicators) {
      const item = byIndicator.get(indicator.indicatorId);
      if (!item || item.achieved === null) {
        throw new Annex11InconsistentRecordError(
          `el estudiante «${student.studentId}» no tiene resultado en «${indicator.code}».`,
        );
      }
      const bucket = counts.get(indicator.indicatorId);
      if (bucket) {
        if (item.achieved) {
          bucket.achieved += 1;
        } else {
          bucket.notAchieved += 1;
        }
      }
    }
  }

  return input.indicators.map((indicator) => {
    const bucket = counts.get(indicator.indicatorId) ?? { achieved: 0, notAchieved: 0 };
    const evaluated = bucket.achieved + bucket.notAchieved;
    return {
      indicatorId: indicator.indicatorId,
      code: indicator.code,
      achievedCount: bucket.achieved,
      notAchievedCount: bucket.notAchieved,
      evaluatedCount: evaluated,
      percentage: calculateAchievementPercentage(bucket.achieved, evaluated),
      threshold: input.threshold,
      target: input.target,
    };
  });
}
