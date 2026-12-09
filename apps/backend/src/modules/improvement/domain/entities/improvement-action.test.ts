import { describe, expect, it } from 'vitest';
import { InvalidImprovementActionError } from '../errors/improvement-errors.js';
import { ImprovementActionCode } from '../value-objects/improvement-action-code.js';
import { ImprovementAction, type RegisterImprovementActionInput } from './improvement-action.js';

const now = new Date('2027-03-10T15:00:00.000Z');

function input(
  overrides: Partial<RegisterImprovementActionInput> = {},
): RegisterImprovementActionInput {
  return {
    id: 'action-1',
    programId: 'program-1',
    code: ImprovementActionCode.of({ programCode: 'EPIS', year: 2027, sequence: 3 }),
    source: { type: 'ATTRIBUTE_RESULT', attributeResultId: 'result-1' },
    name: '  Reforzar bases de datos ',
    description: 'Actualizar el sílabo',
    attributeIds: ['ag-1', 'ag-2'],
    objectiveIds: ['oe-1'],
    deadline: new Date('2027-06-30T00:00:00.000Z'),
    resources: 'Laboratorio',
    goals: 'Llegar al 70 %',
    responsibleMemberId: 'member-1',
    createdBy: 'user-1',
    now,
    ...overrides,
  };
}

describe('ImprovementAction.register (HU-064)', () => {
  it('is born identified, with the generated code, trimmed texts and its links', () => {
    const props = ImprovementAction.register(input()).toProps();

    expect(props).toMatchObject({
      status: 'IDENTIFIED',
      code: 'AM-EPIS-03/2027',
      year: 2027,
      sequence: 3,
      name: 'Reforzar bases de datos',
      attributeIds: ['ag-1', 'ag-2'],
      objectiveIds: ['oe-1'],
      responsibleMemberId: 'member-1',
      source: { type: 'ATTRIBUTE_RESULT', attributeResultId: 'result-1' },
    });
    expect(props.createdAt).toBe(now);
  });

  it('accepts a deadline that is today but not one in the past', () => {
    expect(() =>
      ImprovementAction.register(input({ deadline: new Date('2027-03-10T00:00:00.000Z') })),
    ).not.toThrow();
    expect(() =>
      ImprovementAction.register(input({ deadline: new Date('2027-03-09T00:00:00.000Z') })),
    ).toThrow(InvalidImprovementActionError);
  });

  it.each([
    ['without attributes', { attributeIds: [] }],
    ['without objectives', { objectiveIds: ['  '] }],
    ['with repeated attributes', { attributeIds: ['ag-1', 'ag-1'] }],
    ['with a blank goal', { goals: '   ' }],
    ['with a blank source id', { source: { type: 'MINUTES', minutesId: ' ' } }],
  ] as const)('rejects an action %s', (_label, override) => {
    expect(() => ImprovementAction.register(input(override))).toThrow(
      InvalidImprovementActionError,
    );
  });
});
