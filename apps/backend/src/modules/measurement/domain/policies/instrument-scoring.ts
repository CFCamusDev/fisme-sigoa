import type { InstrumentType } from '../entities/instrument.js';
import { InvalidInstrumentCriteriaError } from '../errors/instrument-errors.js';

export const INSTRUMENT_LIMITS = {
  titleMaxLength: 120,
  minCriteria: 1,
  maxCriteria: 30,
  criterionDescriptionMaxLength: 500,
  rubricMinLevels: 2,
  rubricMaxLevels: 10,
  levelLabelMaxLength: 60,
  levelDescriptorMaxLength: 500,
  minScore: 0,
  maxScore: 100,
  checklistYesLabel: 'Sí',
  checklistNoLabel: 'No',
  checklistMinYesScore: 1,
  checklistNoScore: 0,
  observationGuideScore: 0,
} as const;

export interface InstrumentLevelScoreInput {
  readonly score: number;
}

export interface InstrumentCriterionScoreInput {
  readonly levels: readonly InstrumentLevelScoreInput[];
}

export interface InstrumentLevelValidationInput {
  readonly label: string;
  readonly descriptor: string;
  readonly score: number;
}

export interface InstrumentCriterionValidationInput {
  readonly description: string;
  readonly levels: readonly InstrumentLevelValidationInput[];
}

/**
 * Calcula el puntaje máximo de un instrumento sumando el mayor puntaje de los niveles
 * de cada criterio (RF-055, CA1, CA3).
 */
export function calculateInstrumentMaxScore(
  criteria: readonly InstrumentCriterionScoreInput[],
): number {
  let total = 0;
  for (const criterion of criteria) {
    if (criterion.levels.length === 0) {
      continue;
    }
    let maxLevelScore = criterion.levels[0]!.score;
    for (let i = 1; i < criterion.levels.length; i++) {
      const score = criterion.levels[i]!.score;
      if (score > maxLevelScore) {
        maxLevelScore = score;
      }
    }
    total += maxLevelScore;
  }
  return total;
}

function validateCommonLevelFields(
  criterionNumber: number,
  levelNumber: number,
  level: InstrumentLevelValidationInput,
): { label: string; descriptor: string; score: number } {
  const label = level.label.trim();
  if (label.length === 0 || label.length > INSTRUMENT_LIMITS.levelLabelMaxLength) {
    throw new InvalidInstrumentCriteriaError(
      `La etiqueta del nivel ${levelNumber} del criterio ${criterionNumber} es obligatoria y no puede superar los ${INSTRUMENT_LIMITS.levelLabelMaxLength} caracteres.`,
    );
  }

  const descriptor = level.descriptor.trim();
  if (descriptor.length > INSTRUMENT_LIMITS.levelDescriptorMaxLength) {
    throw new InvalidInstrumentCriteriaError(
      `El descriptor del nivel ${levelNumber} del criterio ${criterionNumber} no puede superar los ${INSTRUMENT_LIMITS.levelDescriptorMaxLength} caracteres.`,
    );
  }

  if (
    !Number.isInteger(level.score) ||
    level.score < INSTRUMENT_LIMITS.minScore ||
    level.score > INSTRUMENT_LIMITS.maxScore
  ) {
    throw new InvalidInstrumentCriteriaError(
      `El puntaje del nivel ${levelNumber} del criterio ${criterionNumber} debe ser un entero entre ${INSTRUMENT_LIMITS.minScore} y ${INSTRUMENT_LIMITS.maxScore}.`,
    );
  }

  return { label, descriptor, score: level.score };
}

function validateRubricLevels(
  criterionNumber: number,
  levels: readonly InstrumentLevelValidationInput[],
): void {
  if (
    levels.length < INSTRUMENT_LIMITS.rubricMinLevels ||
    levels.length > INSTRUMENT_LIMITS.rubricMaxLevels
  ) {
    throw new InvalidInstrumentCriteriaError(
      `El criterio ${criterionNumber} de una rúbrica debe tener entre ${INSTRUMENT_LIMITS.rubricMinLevels} y ${INSTRUMENT_LIMITS.rubricMaxLevels} niveles.`,
    );
  }

  const seenLabels = new Set<string>();
  for (let i = 0; i < levels.length; i++) {
    const { label, descriptor } = validateCommonLevelFields(criterionNumber, i + 1, levels[i]!);
    if (descriptor.length === 0) {
      throw new InvalidInstrumentCriteriaError(
        `El descriptor del nivel «${label}» en el criterio ${criterionNumber} es obligatorio para una rúbrica.`,
      );
    }

    const normalized = label.toLowerCase();
    if (seenLabels.has(normalized)) {
      throw new InvalidInstrumentCriteriaError(
        `La etiqueta «${label}» está repetida en el criterio ${criterionNumber}.`,
      );
    }
    seenLabels.add(normalized);
  }
}

function extractBinaryLevels(
  criterionNumber: number,
  levels: readonly InstrumentLevelValidationInput[],
  typeName: string,
): { yesScore: number; noScore: number } {
  if (levels.length !== 2) {
    throw new InvalidInstrumentCriteriaError(
      `Cada criterio de una ${typeName} debe tener exactamente dos niveles: «${INSTRUMENT_LIMITS.checklistYesLabel}» y «${INSTRUMENT_LIMITS.checklistNoLabel}».`,
    );
  }

  let yesScore: number | null = null;
  let noScore: number | null = null;

  for (let i = 0; i < levels.length; i++) {
    const { label, score } = validateCommonLevelFields(criterionNumber, i + 1, levels[i]!);
    if (label === INSTRUMENT_LIMITS.checklistYesLabel && yesScore === null) {
      yesScore = score;
    } else if (label === INSTRUMENT_LIMITS.checklistNoLabel && noScore === null) {
      noScore = score;
    } else {
      throw new InvalidInstrumentCriteriaError(
        `Cada criterio de una ${typeName} debe usar exactamente los niveles «${INSTRUMENT_LIMITS.checklistYesLabel}» y «${INSTRUMENT_LIMITS.checklistNoLabel}».`,
      );
    }
  }

  if (yesScore === null || noScore === null) {
    throw new InvalidInstrumentCriteriaError(
      `Cada criterio de una ${typeName} debe incluir «${INSTRUMENT_LIMITS.checklistYesLabel}» y «${INSTRUMENT_LIMITS.checklistNoLabel}».`,
    );
  }

  return { yesScore, noScore };
}

function validateChecklistLevels(
  criterionNumber: number,
  levels: readonly InstrumentLevelValidationInput[],
): void {
  const { yesScore, noScore } = extractBinaryLevels(criterionNumber, levels, 'lista de cotejo');

  if (yesScore < INSTRUMENT_LIMITS.checklistMinYesScore) {
    throw new InvalidInstrumentCriteriaError(
      `El nivel «${INSTRUMENT_LIMITS.checklistYesLabel}» del criterio ${criterionNumber} debe tener puntaje mayor o igual a ${INSTRUMENT_LIMITS.checklistMinYesScore}.`,
    );
  }

  if (noScore !== INSTRUMENT_LIMITS.checklistNoScore) {
    throw new InvalidInstrumentCriteriaError(
      `El nivel «${INSTRUMENT_LIMITS.checklistNoLabel}» del criterio ${criterionNumber} debe tener puntaje ${INSTRUMENT_LIMITS.checklistNoScore}.`,
    );
  }
}

function validateObservationGuideLevels(
  criterionNumber: number,
  levels: readonly InstrumentLevelValidationInput[],
): void {
  const { yesScore, noScore } = extractBinaryLevels(criterionNumber, levels, 'guía de observación');

  if (
    yesScore !== INSTRUMENT_LIMITS.observationGuideScore ||
    noScore !== INSTRUMENT_LIMITS.observationGuideScore
  ) {
    throw new InvalidInstrumentCriteriaError(
      `Los niveles de la guía de observación (criterio ${criterionNumber}) deben tener puntaje ${INSTRUMENT_LIMITS.observationGuideScore}.`,
    );
  }
}

/**
 * Valida la estructura de criterios y niveles según el tipo de instrumento (RF-055, RN-070).
 */
export function validateInstrumentCriteria(
  type: InstrumentType,
  criteria: readonly InstrumentCriterionValidationInput[],
): void {
  if (
    criteria.length < INSTRUMENT_LIMITS.minCriteria ||
    criteria.length > INSTRUMENT_LIMITS.maxCriteria
  ) {
    throw new InvalidInstrumentCriteriaError(
      `El instrumento debe tener entre ${INSTRUMENT_LIMITS.minCriteria} y ${INSTRUMENT_LIMITS.maxCriteria} criterios.`,
    );
  }

  for (let i = 0; i < criteria.length; i++) {
    const criterion = criteria[i]!;
    const criterionNumber = i + 1;
    const description = criterion.description.trim();

    if (
      description.length === 0 ||
      description.length > INSTRUMENT_LIMITS.criterionDescriptionMaxLength
    ) {
      throw new InvalidInstrumentCriteriaError(
        `La descripción del criterio ${criterionNumber} es obligatoria y no puede superar los ${INSTRUMENT_LIMITS.criterionDescriptionMaxLength} caracteres.`,
      );
    }

    if (type === 'RUBRIC') {
      validateRubricLevels(criterionNumber, criterion.levels);
    } else if (type === 'CHECKLIST') {
      validateChecklistLevels(criterionNumber, criterion.levels);
    } else {
      validateObservationGuideLevels(criterionNumber, criterion.levels);
    }
  }
}
