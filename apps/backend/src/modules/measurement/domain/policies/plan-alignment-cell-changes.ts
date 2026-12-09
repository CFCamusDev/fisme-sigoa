import {
  AttributeNotInCatalogVersionError,
  CourseNotInStudyPlanError,
  DuplicateAlignmentCellError,
  MarkNotInScaleError,
  TooManyAlignmentChangesError,
} from '../errors/alignment-errors.js';
import type { AlignmentMarkScale } from '../value-objects/alignment-mark-scale.js';

export const MAX_ALIGNMENT_CHANGES_PER_REQUEST = 100;

export interface AlignmentCellChangeInput {
  readonly courseId: string;
  readonly attributeId: string;
  readonly mark: string | null;
}

export interface PlannedCellSet {
  readonly courseId: string;
  readonly attributeId: string;
  readonly mark: string;
  readonly previousMark: string | null;
}

export interface PlannedCellClear {
  readonly courseId: string;
  readonly attributeId: string;
  readonly previousMark: string;
}

export interface PlannedCellUnchanged {
  readonly courseId: string;
  readonly attributeId: string;
  readonly mark: string | null;
}

export interface PlannedAlignmentCellChanges {
  readonly toSet: readonly PlannedCellSet[];
  readonly toClear: readonly PlannedCellClear[];
  readonly unchanged: readonly PlannedCellUnchanged[];
}

export interface PlanAlignmentCellChangesInput {
  readonly changes: readonly AlignmentCellChangeInput[];
  readonly currentMarks: readonly {
    readonly courseId: string;
    readonly attributeId: string;
    readonly mark: string;
  }[];
  readonly courseIds: ReadonlySet<string>;
  readonly attributeIds: ReadonlySet<string>;
  readonly markScale: AlignmentMarkScale;
}

function cellKey(courseId: string, attributeId: string): string {
  return `${courseId}::${attributeId}`;
}

/** Valida un lote de cambios sobre la matriz y lo clasifica en altas/reemplazos, borrados y sin efecto. */
export function planAlignmentCellChanges(
  input: PlanAlignmentCellChangesInput,
): PlannedAlignmentCellChanges {
  const { changes, currentMarks, courseIds, attributeIds, markScale } = input;

  if (changes.length === 0 || changes.length > MAX_ALIGNMENT_CHANGES_PER_REQUEST) {
    throw new TooManyAlignmentChangesError(changes.length, MAX_ALIGNMENT_CHANGES_PER_REQUEST);
  }

  const currentMap = new Map<string, string>();
  for (const existing of currentMarks) {
    currentMap.set(cellKey(existing.courseId, existing.attributeId), existing.mark);
  }

  const seenCells = new Set<string>();
  const toSet: PlannedCellSet[] = [];
  const toClear: PlannedCellClear[] = [];
  const unchanged: PlannedCellUnchanged[] = [];

  for (const change of changes) {
    const key = cellKey(change.courseId, change.attributeId);
    if (seenCells.has(key)) {
      throw new DuplicateAlignmentCellError(change.courseId, change.attributeId);
    }
    seenCells.add(key);

    if (!courseIds.has(change.courseId)) {
      throw new CourseNotInStudyPlanError(change.courseId);
    }

    if (!attributeIds.has(change.attributeId)) {
      throw new AttributeNotInCatalogVersionError(change.attributeId);
    }

    if (change.mark !== null && !markScale.contains(change.mark)) {
      throw new MarkNotInScaleError(change.mark);
    }

    const previousMark = currentMap.get(key) ?? null;

    if (previousMark === change.mark) {
      unchanged.push({
        courseId: change.courseId,
        attributeId: change.attributeId,
        mark: change.mark,
      });
      continue;
    }

    if (change.mark === null) {
      if (previousMark !== null) {
        toClear.push({
          courseId: change.courseId,
          attributeId: change.attributeId,
          previousMark,
        });
      }
      continue;
    }

    toSet.push({
      courseId: change.courseId,
      attributeId: change.attributeId,
      mark: change.mark,
      previousMark,
    });
  }

  return { toSet, toClear, unchanged };
}
