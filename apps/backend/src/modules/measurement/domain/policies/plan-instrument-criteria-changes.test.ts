import { describe, expect, it } from 'vitest';
import type { CriterionLevel } from '../entities/criterion-level.js';
import type { InstrumentCriterion } from '../entities/instrument-criterion.js';
import { InvalidInstrumentCriteriaError } from '../errors/instrument-errors.js';
import { planInstrumentCriteriaChanges } from './plan-instrument-criteria-changes.js';

const NOW = new Date('2026-12-07T00:00:00.000Z');

function makeCurrent(): {
  criteria: InstrumentCriterion[];
  levels: CriterionLevel[];
} {
  return {
    criteria: [
      {
        id: 'crit-1',
        instrumentId: 'inst-1',
        order: 1,
        description: 'Criterio 1',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'crit-2',
        instrumentId: 'inst-1',
        order: 2,
        description: 'Criterio 2',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    levels: [
      {
        id: 'lvl-1',
        criterionId: 'crit-1',
        order: 1,
        label: 'Sí',
        descriptor: '',
        score: 2,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'lvl-2',
        criterionId: 'crit-1',
        order: 2,
        label: 'No',
        descriptor: '',
        score: 0,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'lvl-3',
        criterionId: 'crit-2',
        order: 1,
        label: 'Sí',
        descriptor: '',
        score: 2,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'lvl-4',
        criterionId: 'crit-2',
        order: 2,
        label: 'No',
        descriptor: '',
        score: 0,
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
    return `gen-${seq}`;
  };
}

describe('planInstrumentCriteriaChanges (HU-055, D6)', () => {
  it('keeps the id of existing criteria and creates new ones', () => {
    const { criteria, levels } = makeCurrent();

    const plan = planInstrumentCriteriaChanges({
      currentCriteria: criteria,
      currentLevels: levels,
      inputCriteria: [
        {
          id: 'crit-1',
          description: 'Criterio 1',
          levels: [
            { label: 'Sí', descriptor: '', score: 2 },
            { label: 'No', descriptor: '', score: 0 },
          ],
        },
        {
          description: 'Criterio nuevo',
          levels: [
            { label: 'Sí', descriptor: '', score: 2 },
            { label: 'No', descriptor: '', score: 0 },
          ],
        },
      ],
      generateId: makeIdGenerator(),
    });

    expect(plan.upserts[0]?.id).toBe('crit-1');
    expect(plan.upserts[1]?.id).toBe('gen-3');
    expect(plan.changed).toBe(true);
  });

  it('deletes the criteria that are no longer sent', () => {
    const { criteria, levels } = makeCurrent();

    const plan = planInstrumentCriteriaChanges({
      currentCriteria: criteria,
      currentLevels: levels,
      inputCriteria: [
        {
          id: 'crit-1',
          description: 'Criterio 1',
          levels: [
            { label: 'Sí', descriptor: '', score: 2 },
            { label: 'No', descriptor: '', score: 0 },
          ],
        },
      ],
      generateId: makeIdGenerator(),
    });

    expect(plan.deleteIds).toEqual(['crit-2']);
    expect(plan.changed).toBe(true);
  });

  it('renumbers the order from the position', () => {
    const { criteria, levels } = makeCurrent();

    const plan = planInstrumentCriteriaChanges({
      currentCriteria: criteria,
      currentLevels: levels,
      inputCriteria: [
        {
          id: 'crit-2',
          description: 'Criterio 2',
          levels: [
            { label: 'Sí', descriptor: '', score: 2 },
            { label: 'No', descriptor: '', score: 0 },
          ],
        },
        {
          id: 'crit-1',
          description: 'Criterio 1',
          levels: [
            { label: 'Sí', descriptor: '', score: 2 },
            { label: 'No', descriptor: '', score: 0 },
          ],
        },
      ],
      generateId: makeIdGenerator(),
    });

    expect(plan.upserts.map((item) => ({ id: item.id, order: item.order }))).toEqual([
      { id: 'crit-2', order: 1 },
      { id: 'crit-1', order: 2 },
    ]);
    expect(plan.changed).toBe(true);
  });

  it('rejects repeated ids', () => {
    const { criteria, levels } = makeCurrent();

    expect(() =>
      planInstrumentCriteriaChanges({
        currentCriteria: criteria,
        currentLevels: levels,
        inputCriteria: [
          {
            id: 'crit-1',
            description: 'Criterio 1',
            levels: [
              { label: 'Sí', descriptor: '', score: 2 },
              { label: 'No', descriptor: '', score: 0 },
            ],
          },
          {
            id: 'crit-1',
            description: 'Repetido',
            levels: [
              { label: 'Sí', descriptor: '', score: 2 },
              { label: 'No', descriptor: '', score: 0 },
            ],
          },
        ],
        generateId: makeIdGenerator(),
      }),
    ).toThrow(InvalidInstrumentCriteriaError);
  });

  it('rejects an id that does not belong to the instrument', () => {
    const { criteria, levels } = makeCurrent();

    expect(() =>
      planInstrumentCriteriaChanges({
        currentCriteria: criteria,
        currentLevels: levels,
        inputCriteria: [
          {
            id: 'foreign-criterion-id',
            description: 'Ajeno',
            levels: [
              { label: 'Sí', descriptor: '', score: 2 },
              { label: 'No', descriptor: '', score: 0 },
            ],
          },
        ],
        generateId: makeIdGenerator(),
      }),
    ).toThrow(InvalidInstrumentCriteriaError);
  });

  it('reports no change for an identical body', () => {
    const { criteria, levels } = makeCurrent();

    const plan = planInstrumentCriteriaChanges({
      currentCriteria: criteria,
      currentLevels: levels,
      inputCriteria: [
        {
          id: 'crit-1',
          description: '  Criterio 1 ',
          levels: [
            { label: 'Sí', descriptor: '', score: 2 },
            { label: 'No', descriptor: '', score: 0 },
          ],
        },
        {
          id: 'crit-2',
          description: 'Criterio 2',
          levels: [
            { label: 'Sí', descriptor: '', score: 2 },
            { label: 'No', descriptor: '', score: 0 },
          ],
        },
      ],
      generateId: makeIdGenerator(),
    });

    expect(plan.changed).toBe(false);
    expect(plan.deleteIds).toEqual([]);
  });
});
