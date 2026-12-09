import type { CriterionLevel } from '../entities/criterion-level.js';
import type { InstrumentCriterion } from '../entities/instrument-criterion.js';
import { InvalidInstrumentCriteriaError } from '../errors/instrument-errors.js';
import type { ReplaceCriterionLevelInput } from '../ports/criterion-level-repository.js';
import type { UpsertInstrumentCriterionInput } from '../ports/instrument-criterion-repository.js';

export interface SaveCriterionLevelInput {
  readonly label: string;
  readonly descriptor: string;
  readonly score: number;
}

export interface SaveCriterionInput {
  readonly id?: string;
  readonly description: string;
  readonly levels: readonly SaveCriterionLevelInput[];
}

export interface PlanInstrumentCriteriaChangesInput {
  readonly currentCriteria: readonly InstrumentCriterion[];
  readonly currentLevels: readonly CriterionLevel[];
  readonly inputCriteria: readonly SaveCriterionInput[];
  readonly generateId: () => string;
}

export interface PlannedInstrumentCriteriaChanges {
  readonly upserts: readonly UpsertInstrumentCriterionInput[];
  readonly deleteIds: readonly string[];
  readonly levels: readonly ReplaceCriterionLevelInput[];
  readonly changed: boolean;
}

/**
 * Concilia los criterios enviados con los actuales conservando los IDs existentes,
 * reordenando por posición y detectando si hubo cambios reales (D6).
 */
export function planInstrumentCriteriaChanges(
  input: PlanInstrumentCriteriaChangesInput,
): PlannedInstrumentCriteriaChanges {
  const currentById = new Map(input.currentCriteria.map((criterion) => [criterion.id, criterion]));
  const seenInputIds = new Set<string>();

  for (const item of input.inputCriteria) {
    if (item.id === undefined) {
      continue;
    }
    if (seenInputIds.has(item.id)) {
      throw new InvalidInstrumentCriteriaError(
        `El criterio con ID «${item.id}» está repetido en la solicitud.`,
      );
    }
    if (!currentById.has(item.id)) {
      throw new InvalidInstrumentCriteriaError(
        `El criterio con ID «${item.id}» no pertenece a este instrumento.`,
      );
    }
    seenInputIds.add(item.id);
  }

  const deleteIds = input.currentCriteria
    .filter((criterion) => !seenInputIds.has(criterion.id))
    .map((criterion) => criterion.id);

  const upserts: UpsertInstrumentCriterionInput[] = [];
  const levels: ReplaceCriterionLevelInput[] = [];

  for (let i = 0; i < input.inputCriteria.length; i++) {
    const item = input.inputCriteria[i]!;
    const criterionId = item.id ?? input.generateId();
    const order = i + 1;
    const description = item.description.trim();

    upserts.push({
      id: criterionId,
      order,
      description,
    });

    for (let j = 0; j < item.levels.length; j++) {
      const level = item.levels[j]!;
      levels.push({
        id: input.generateId(),
        criterionId,
        order: j + 1,
        label: level.label.trim(),
        descriptor: level.descriptor.trim(),
        score: level.score,
      });
    }
  }

  const changed = hasCriteriaOrLevelsChanged(
    input.currentCriteria,
    input.currentLevels,
    upserts,
    levels,
    deleteIds,
  );

  return {
    upserts,
    deleteIds,
    levels,
    changed,
  };
}

function hasCriteriaOrLevelsChanged(
  currentCriteria: readonly InstrumentCriterion[],
  currentLevels: readonly CriterionLevel[],
  upserts: readonly UpsertInstrumentCriterionInput[],
  nextLevels: readonly ReplaceCriterionLevelInput[],
  deleteIds: readonly string[],
): boolean {
  if (deleteIds.length > 0 || upserts.length !== currentCriteria.length) {
    return true;
  }

  const sortedCurrentCriteria = [...currentCriteria].sort((a, b) => a.order - b.order);
  const currentLevelsByCriterion = groupSortedLevels(currentLevels);
  const nextLevelsByCriterion = groupSortedLevels(nextLevels);

  for (let i = 0; i < upserts.length; i++) {
    const current = sortedCurrentCriteria[i]!;
    const next = upserts[i]!;

    if (
      current.id !== next.id ||
      current.order !== next.order ||
      current.description !== next.description
    ) {
      return true;
    }

    const currLvls = currentLevelsByCriterion.get(current.id) ?? [];
    const nextLvls = nextLevelsByCriterion.get(next.id) ?? [];
    if (currLvls.length !== nextLvls.length) {
      return true;
    }

    for (let j = 0; j < currLvls.length; j++) {
      const currLvl = currLvls[j]!;
      const nextLvl = nextLvls[j]!;
      if (
        currLvl.order !== nextLvl.order ||
        currLvl.label !== nextLvl.label ||
        currLvl.descriptor !== nextLvl.descriptor ||
        currLvl.score !== nextLvl.score
      ) {
        return true;
      }
    }
  }

  return false;
}

function groupSortedLevels<T extends { readonly criterionId: string; readonly order: number }>(
  levels: readonly T[],
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const level of levels) {
    const list = map.get(level.criterionId) ?? [];
    list.push(level);
    map.set(level.criterionId, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.order - b.order);
  }
  return map;
}
