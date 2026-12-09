import type { CriterionLevel } from '../entities/criterion-level.js';
import type { InstrumentCriterion } from '../entities/instrument-criterion.js';
import {
  isExampleInstrument,
  type Instrument,
  type InstrumentType,
} from '../entities/instrument.js';
import {
  InstrumentCopySourceNotAllowedError,
  InvalidInstrumentCriteriaError,
} from '../errors/instrument-errors.js';
import { calculateInstrumentMaxScore, INSTRUMENT_LIMITS } from './instrument-scoring.js';

export interface AssertCopySourceAllowedInput {
  readonly source: Pick<Instrument, 'id' | 'courseOfferingId' | 'status'>;
  readonly sourceCourseId: string | null;
  readonly targetCourseId: string;
}

export interface PlannedCopiedCriterion {
  readonly id: string;
  readonly order: number;
  readonly description: string;
  readonly levels: readonly PlannedCopiedLevel[];
}

export interface PlannedCopiedLevel {
  readonly id: string;
  readonly criterionId: string;
  readonly order: number;
  readonly label: string;
  readonly descriptor: string;
  readonly score: number;
}

export interface PlanInstrumentCopyInput {
  readonly source: Instrument;
  readonly sourceCourseId: string | null;
  readonly targetCourseId: string;
  readonly title?: string;
  readonly criteria: readonly InstrumentCriterion[];
  readonly levels: readonly CriterionLevel[];
  readonly generateId: () => string;
}

export interface PlannedInstrumentCopy {
  readonly type: InstrumentType;
  readonly title: string;
  readonly version: number;
  readonly maxScore: number;
  readonly sourceInstrumentId: string;
  readonly criteria: readonly PlannedCopiedCriterion[];
  readonly levels: readonly PlannedCopiedLevel[];
}

/**
 * Verifica que el instrumento de origen pueda copiarse hacia el curso destino (D8).
 * Solo se permiten ejemplos institucionales o instrumentos Aprobados/Obsoletos del mismo curso.
 */
export function assertCopySourceAllowed(input: AssertCopySourceAllowedInput): void {
  if (isExampleInstrument(input.source)) {
    return;
  }

  if (input.source.status !== 'APPROVED' && input.source.status !== 'OBSOLETE') {
    throw new InstrumentCopySourceNotAllowedError(
      `Solo se pueden copiar ejemplos o instrumentos aprobados u obsoletos (estado actual: ${input.source.status}).`,
    );
  }

  if (!input.sourceCourseId || input.sourceCourseId !== input.targetCourseId) {
    throw new InstrumentCopySourceNotAllowedError(
      'Solo se pueden copiar versiones anteriores del mismo curso.',
    );
  }
}

/**
 * Construye el plan inmutable de copia de un instrumento con nuevos identificadores,
 * versión calculada según D7 y puntaje máximo recalculado por el dominio.
 */
export function planInstrumentCopy(input: PlanInstrumentCopyInput): PlannedInstrumentCopy {
  assertCopySourceAllowed({
    source: input.source,
    sourceCourseId: input.sourceCourseId,
    targetCourseId: input.targetCourseId,
  });

  const resolvedTitle = (input.title ?? input.source.title).trim();
  if (resolvedTitle.length === 0 || resolvedTitle.length > INSTRUMENT_LIMITS.titleMaxLength) {
    throw new InvalidInstrumentCriteriaError(
      `El título del instrumento es obligatorio y no puede superar los ${INSTRUMENT_LIMITS.titleMaxLength} caracteres.`,
    );
  }

  const version = isExampleInstrument(input.source) ? 1 : input.source.version + 1;

  const levelsByCriterion = new Map<string, CriterionLevel[]>();
  for (const level of input.levels) {
    const list = levelsByCriterion.get(level.criterionId) ?? [];
    list.push(level);
    levelsByCriterion.set(level.criterionId, list);
  }

  const sortedCriteria = [...input.criteria].sort((a, b) => a.order - b.order);
  const plannedCriteria: PlannedCopiedCriterion[] = [];
  const plannedLevels: PlannedCopiedLevel[] = [];

  for (let i = 0; i < sortedCriteria.length; i++) {
    const sourceCriterion = sortedCriteria[i]!;
    const newCriterionId = input.generateId();
    const sourceLevels = [...(levelsByCriterion.get(sourceCriterion.id) ?? [])].sort(
      (a, b) => a.order - b.order,
    );

    const criterionLevels: PlannedCopiedLevel[] = sourceLevels.map((level, levelIndex) => ({
      id: input.generateId(),
      criterionId: newCriterionId,
      order: levelIndex + 1,
      label: level.label,
      descriptor: level.descriptor,
      score: level.score,
    }));

    plannedCriteria.push({
      id: newCriterionId,
      order: i + 1,
      description: sourceCriterion.description,
      levels: criterionLevels,
    });
    plannedLevels.push(...criterionLevels);
  }

  const maxScore = calculateInstrumentMaxScore(plannedCriteria);

  return {
    type: input.source.type,
    title: resolvedTitle,
    version,
    maxScore,
    sourceInstrumentId: input.source.id,
    criteria: plannedCriteria,
    levels: plannedLevels,
  };
}
