import { describe, expect, it } from 'vitest';
import {
  IMPROVEMENT_ACTION_MAX_ATTRIBUTES,
  IMPROVEMENT_ACTION_NAME_MAX,
  IMPROVEMENT_ACTION_PAGE_SIZE_MAX,
  improvementActionSchema,
  listImprovementActionsQuerySchema,
  listImprovementActionsResponseSchema,
  registerImprovementActionRequestSchema,
} from './improvement-actions.js';

const common = {
  name: 'Reforzar el curso de bases de datos',
  description: 'Actualizar el sílabo y las prácticas.',
  attributeIds: ['ag-1'],
  objectiveIds: ['oe-1'],
  deadline: '2027-06-30',
  resources: 'Laboratorio y horas docentes',
  goals: 'Subir el logro al 70 %',
  responsibleMemberId: 'member-1',
};
const fromResult = { sourceType: 'ATTRIBUTE_RESULT', attributeResultId: 'res-1', ...common };

describe('registerImprovementActionRequestSchema', () => {
  it('accepts an action that comes from an attribute result', () => {
    expect(registerImprovementActionRequestSchema.safeParse(fromResult).success).toBe(true);
  });

  it('accepts an action that comes from minutes without a result id', () => {
    const { attributeResultId: _unused, ...rest } = fromResult;
    const parsed = registerImprovementActionRequestSchema.safeParse({
      ...rest,
      sourceType: 'MINUTES',
      minutesId: 'minutes-1',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects a source id that does not match its type', () => {
    const { attributeResultId: _unused, ...rest } = fromResult;
    expect(
      registerImprovementActionRequestSchema.safeParse({ ...rest, minutesId: 'minutes-1' }).success,
    ).toBe(false);
    expect(
      registerImprovementActionRequestSchema.safeParse({ ...fromResult, minutesId: 'minutes-1' })
        .success,
    ).toBe(false);
  });

  it('rejects unknown fields, including a client-sent code', () => {
    expect(
      registerImprovementActionRequestSchema.safeParse({ ...fromResult, code: 'AM-EPIS-01/2027' })
        .success,
    ).toBe(false);
  });

  it('rejects out-of-range lists, texts and dates', () => {
    const cases = [
      { attributeIds: [] },
      { objectiveIds: [] },
      {
        attributeIds: Array.from(
          { length: IMPROVEMENT_ACTION_MAX_ATTRIBUTES + 1 },
          (_, index) => `ag-${index}`,
        ),
      },
      { name: 'x'.repeat(IMPROVEMENT_ACTION_NAME_MAX + 1) },
      { goals: '   ' },
      { deadline: '2027-02-30' },
      { deadline: '30/06/2027' },
    ];
    for (const override of cases) {
      const parsed = registerImprovementActionRequestSchema.safeParse({
        ...fromResult,
        ...override,
      });
      expect(parsed.success, JSON.stringify(override).slice(0, 60)).toBe(false);
    }
  });
});

describe('listImprovementActionsQuerySchema', () => {
  it('applies the default pagination', () => {
    expect(listImprovementActionsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it('parses withoutPlan boolean strings and rejects non-boolean values', () => {
    expect(listImprovementActionsQuerySchema.parse({ withoutPlan: 'true' }).withoutPlan).toBe(true);
    expect(listImprovementActionsQuerySchema.parse({ withoutPlan: 'false' }).withoutPlan).toBe(
      false,
    );
    expect(listImprovementActionsQuerySchema.safeParse({ withoutPlan: 'invalid' }).success).toBe(
      false,
    );
  });

  it('rejects an oversized page, an unknown status and unknown fields', () => {
    expect(
      listImprovementActionsQuerySchema.safeParse({
        pageSize: IMPROVEMENT_ACTION_PAGE_SIZE_MAX + 1,
      }).success,
    ).toBe(false);
    expect(listImprovementActionsQuerySchema.safeParse({ status: 'DONE' }).success).toBe(false);
    expect(listImprovementActionsQuerySchema.safeParse({ sort: 'asc' }).success).toBe(false);
  });
});

describe('improvementActionSchema', () => {
  const dto = {
    id: 'a1',
    code: 'AM-EPIS-01/2027',
    year: 2027,
    sequence: 1,
    sourceType: 'MINUTES',
    attributeResultId: null,
    minutesId: 'm1',
    ...common,
    status: 'IDENTIFIED',
    planId: null,
    createdAt: '2027-01-10T10:00:00.000Z',
  };

  it('accepts a null result id for an action that comes from minutes', () => {
    expect(improvementActionSchema.safeParse(dto).success).toBe(true);
    expect(
      listImprovementActionsResponseSchema.safeParse({
        items: [dto],
        total: 1,
        page: 1,
        pageSize: 20,
      }).success,
    ).toBe(true);
  });
});
