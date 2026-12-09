import { describe, expect, it } from 'vitest';
import type { CriterionLevel } from '../entities/criterion-level.js';
import type { InstrumentCriterion } from '../entities/instrument-criterion.js';
import type { Instrument } from '../entities/instrument.js';
import { InstrumentCopySourceNotAllowedError } from '../errors/instrument-errors.js';
import { assertCopySourceAllowed, planInstrumentCopy } from './instrument-copy.js';

const NOW = new Date('2026-12-07T00:00:00.000Z');

function makeInstrument(overrides: Partial<Instrument> = {}): Instrument {
  const courseOfferingId =
    overrides.courseOfferingId === undefined ? 'offering-1' : overrides.courseOfferingId;
  return {
    id: 'inst-1',
    courseOfferingId,
    exampleCode: courseOfferingId === null ? 'INS-RUBRIC-TESIS2' : null,
    isExample: courseOfferingId === null,
    type: 'RUBRIC',
    title: 'Rúbrica original',
    version: 1,
    status: 'APPROVED',
    maxScore: 99,
    sourceInstrumentId: null,
    createdBy: courseOfferingId === null ? null : 'teacher-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeCriteriaAndLevels(): {
  criteria: InstrumentCriterion[];
  levels: CriterionLevel[];
} {
  return {
    criteria: [
      {
        id: 'crit-2',
        instrumentId: 'inst-1',
        order: 2,
        description: 'Segundo criterio',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'crit-1',
        instrumentId: 'inst-1',
        order: 1,
        description: 'Primer criterio',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    levels: [
      {
        id: 'lvl-2',
        criterionId: 'crit-1',
        order: 2,
        label: 'Regular',
        descriptor: 'Cumple parcialmente',
        score: 2,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'lvl-1',
        criterionId: 'crit-1',
        order: 1,
        label: 'Excelente',
        descriptor: 'Cumple todo',
        score: 4,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'lvl-3',
        criterionId: 'crit-2',
        order: 1,
        label: 'Excelente',
        descriptor: 'Cumple todo',
        score: 6,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
  };
}

function makeIdGenerator() {
  let seq = 0;
  return () => {
    seq += 1;
    return `new-id-${seq}`;
  };
}

describe('instrument-copy (HU-055, CA2, D7, D8)', () => {
  it('allows copying an example', () => {
    const example = makeInstrument({ courseOfferingId: null, status: 'APPROVED' });

    expect(() =>
      assertCopySourceAllowed({
        source: example,
        sourceCourseId: null,
        targetCourseId: 'course-1',
      }),
    ).not.toThrow();
  });

  it('allows copying an approved instrument of the same course', () => {
    const source = makeInstrument({ status: 'APPROVED' });

    expect(() =>
      assertCopySourceAllowed({
        source,
        sourceCourseId: 'course-1',
        targetCourseId: 'course-1',
      }),
    ).not.toThrow();
  });

  it('allows copying an obsolete instrument of the same course', () => {
    const source = makeInstrument({ status: 'OBSOLETE' });

    expect(() =>
      assertCopySourceAllowed({
        source,
        sourceCourseId: 'course-1',
        targetCourseId: 'course-1',
      }),
    ).not.toThrow();
  });

  it('rejects a draft source', () => {
    const source = makeInstrument({ status: 'DRAFT' });

    expect(() =>
      assertCopySourceAllowed({
        source,
        sourceCourseId: 'course-1',
        targetCourseId: 'course-1',
      }),
    ).toThrow(InstrumentCopySourceNotAllowedError);
  });

  it('rejects a pending-approval source', () => {
    const source = makeInstrument({ status: 'PENDING_APPROVAL' });

    expect(() =>
      assertCopySourceAllowed({
        source,
        sourceCourseId: 'course-1',
        targetCourseId: 'course-1',
      }),
    ).toThrow(InstrumentCopySourceNotAllowedError);
  });

  it('rejects a source of another course', () => {
    const source = makeInstrument({ status: 'APPROVED' });

    expect(() =>
      assertCopySourceAllowed({
        source,
        sourceCourseId: 'course-1',
        targetCourseId: 'course-2',
      }),
    ).toThrow(InstrumentCopySourceNotAllowedError);
  });

  it('starts at version 1 when the source is an example', () => {
    const example = makeInstrument({
      courseOfferingId: null,
      version: 3,
      status: 'APPROVED',
    });
    const { criteria, levels } = makeCriteriaAndLevels();

    const planned = planInstrumentCopy({
      source: example,
      sourceCourseId: null,
      targetCourseId: 'course-1',
      criteria,
      levels,
      generateId: makeIdGenerator(),
    });

    expect(planned.version).toBe(1);
    expect(planned.sourceInstrumentId).toBe(example.id);
  });

  it('increments the version when the source is an own instrument', () => {
    const source = makeInstrument({ version: 2, status: 'APPROVED' });
    const { criteria, levels } = makeCriteriaAndLevels();

    const planned = planInstrumentCopy({
      source,
      sourceCourseId: 'course-1',
      targetCourseId: 'course-1',
      criteria,
      levels,
      generateId: makeIdGenerator(),
    });

    expect(planned.version).toBe(3);
  });

  it('keeps the criteria and levels with new ids and the same order', () => {
    const source = makeInstrument();
    const { criteria, levels } = makeCriteriaAndLevels();

    const planned = planInstrumentCopy({
      source,
      sourceCourseId: 'course-1',
      targetCourseId: 'course-1',
      criteria,
      levels,
      generateId: makeIdGenerator(),
    });

    expect(planned.criteria.map((c) => ({ order: c.order, description: c.description }))).toEqual([
      { order: 1, description: 'Primer criterio' },
      { order: 2, description: 'Segundo criterio' },
    ]);
    expect(planned.criteria[0]!.id).not.toBe('crit-1');
    expect(planned.criteria[0]!.levels.map((l) => ({ order: l.order, label: l.label }))).toEqual([
      { order: 1, label: 'Excelente' },
      { order: 2, label: 'Regular' },
    ]);
    expect(
      planned.levels.every((l) => l.id !== 'lvl-1' && l.id !== 'lvl-2' && l.id !== 'lvl-3'),
    ).toBe(true);
  });

  it('recalculates the maximum score instead of copying it', () => {
    const source = makeInstrument({ maxScore: 99 });
    const { criteria, levels } = makeCriteriaAndLevels();

    const planned = planInstrumentCopy({
      source,
      sourceCourseId: 'course-1',
      targetCourseId: 'course-1',
      criteria,
      levels,
      generateId: makeIdGenerator(),
    });

    expect(planned.maxScore).toBe(10);
  });

  it('uses the requested title trimmed or the source title', () => {
    const source = makeInstrument({ title: 'Título del origen' });
    const { criteria, levels } = makeCriteriaAndLevels();

    const withCustomTitle = planInstrumentCopy({
      source,
      sourceCourseId: 'course-1',
      targetCourseId: 'course-1',
      title: '  Título adaptado  ',
      criteria,
      levels,
      generateId: makeIdGenerator(),
    });
    expect(withCustomTitle.title).toBe('Título adaptado');

    const withDefaultTitle = planInstrumentCopy({
      source,
      sourceCourseId: 'course-1',
      targetCourseId: 'course-1',
      criteria,
      levels,
      generateId: makeIdGenerator(),
    });
    expect(withDefaultTitle.title).toBe('Título del origen');
  });
});
