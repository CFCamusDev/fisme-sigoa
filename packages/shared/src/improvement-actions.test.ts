import { describe, expect, it } from 'vitest';
import {
  ACTION_FOLLOW_UP_COMMENT_MAX,
  ACTION_FOLLOW_UP_MAX_EVIDENCES,
  IMPROVEMENT_ACTION_MAX_ATTRIBUTES,
  IMPROVEMENT_ACTION_NAME_MAX,
  IMPROVEMENT_ACTION_PAGE_SIZE_MAX,
  advanceImprovementActionRequestSchema,
  improvementActionDetailSchema,
  improvementActionIdParamSchema,
  improvementActionSchema,
  listImprovementActionsQuerySchema,
  listImprovementActionsResponseSchema,
  registerActionFollowUpRequestSchema,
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
    startedAt: null,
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

describe('advanceImprovementActionRequestSchema (HU-066)', () => {
  it('accepts only the in progress target and rejects unknown fields', () => {
    expect(
      advanceImprovementActionRequestSchema.safeParse({ targetStatus: 'IN_PROGRESS' }).success,
    ).toBe(true);
    expect(
      advanceImprovementActionRequestSchema.safeParse({ targetStatus: 'EVALUATED' }).success,
    ).toBe(false);
    expect(advanceImprovementActionRequestSchema.safeParse({}).success).toBe(false);
    expect(
      advanceImprovementActionRequestSchema.safeParse({ targetStatus: 'IN_PROGRESS', extra: 1 })
        .success,
    ).toBe(false);
  });

  it('bounds the action id parameter', () => {
    expect(improvementActionIdParamSchema.safeParse({ id: 'a'.repeat(65) }).success).toBe(false);
    expect(improvementActionIdParamSchema.safeParse({ id: 'a1' }).success).toBe(true);
  });
});

describe('registerActionFollowUpRequestSchema (HU-066)', () => {
  const valid = {
    progressPercent: 40,
    comment: 'Se actualizó el sílabo',
    evidences: [{ url: 'https://example.com/silabo', description: 'Sílabo actualizado' }],
  };

  it('accepts progress, comment and evidence links', () => {
    expect(registerActionFollowUpRequestSchema.safeParse(valid).success).toBe(true);
    expect(
      registerActionFollowUpRequestSchema.safeParse({ ...valid, progressPercent: 0 }).success,
    ).toBe(true);
  });

  it.each([
    ['progress above 100', { ...valid, progressPercent: 101 }],
    ['negative progress', { ...valid, progressPercent: -1 }],
    ['fractional progress', { ...valid, progressPercent: 10.5 }],
    ['blank comment', { ...valid, comment: '   ' }],
    ['oversized comment', { ...valid, comment: 'a'.repeat(ACTION_FOLLOW_UP_COMMENT_MAX + 1) }],
    ['no evidences', { ...valid, evidences: [] }],
    [
      'too many evidences',
      {
        ...valid,
        evidences: Array.from(
          { length: ACTION_FOLLOW_UP_MAX_EVIDENCES + 1 },
          () => valid.evidences[0],
        ),
      },
    ],
    ['http link', { ...valid, evidences: [{ url: 'http://example.com', description: 'x' }] }],
    [
      'javascript link',
      { ...valid, evidences: [{ url: 'javascript:alert(1)', description: 'x' }] },
    ],
    [
      'blank description',
      { ...valid, evidences: [{ url: 'https://example.com', description: ' ' }] },
    ],
    ['unknown field', { ...valid, extra: true }],
  ])('rejects %s', (_label, body) => {
    expect(registerActionFollowUpRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('improvementActionDetailSchema (HU-066)', () => {
  const action = {
    id: 'a1',
    code: 'AM-EPIS-01/2027',
    year: 2027,
    sequence: 1,
    sourceType: 'MINUTES',
    attributeResultId: null,
    minutesId: 'm1',
    ...common,
    status: 'IN_PROGRESS',
    planId: 'p1',
    startedAt: '2027-02-01T10:00:00.000Z',
    createdAt: '2027-01-10T10:00:00.000Z',
    responsible: {
      id: 'cm-1',
      fullName: 'Ana Torres',
      degree: 'Dr.',
    },
    objectives: [],
    attributes: [],
    source: {
      type: 'MINUTES',
      attributeResult: null,
      minutes: {
        id: 'm1',
        sessionId: 's1',
        number: 'AM-EPIS-01/2027',
        status: 'SIGNED',
        replacedByNumber: null,
      },
    },
    report: null,
    impactEvaluation: null,
  };

  it('accepts an action without follow-ups and rejects unknown fields', () => {
    expect(improvementActionDetailSchema.safeParse({ ...action, followUps: [] }).success).toBe(
      true,
    );
    expect(
      improvementActionDetailSchema.safeParse({ ...action, followUps: [], extra: 1 }).success,
    ).toBe(false);
  });

  it('accepts a follow-up with its evidences', () => {
    const followUp = {
      id: 'f1',
      actionId: 'a1',
      progressPercent: 50,
      comment: 'Avance',
      evidences: [{ url: 'https://example.com/a', description: 'Evidencia' }],
      createdBy: 'u1',
      createdAt: '2027-02-02T10:00:00.000Z',
    };
    expect(
      improvementActionDetailSchema.safeParse({ ...action, followUps: [followUp] }).success,
    ).toBe(true);
  });
});
