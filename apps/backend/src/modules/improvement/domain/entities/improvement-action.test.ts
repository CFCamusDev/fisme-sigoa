import { describe, expect, it } from 'vitest';
import {
  ImprovementActionAlreadyStartedError,
  InvalidImprovementActionError,
  InvalidImprovementActionTransitionError,
} from '../errors/improvement-errors.js';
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

describe('ImprovementAction.start (HU-066)', () => {
  const startedAt = new Date('2027-04-05T14:00:00.000Z');

  function approved(): ImprovementAction {
    const props = ImprovementAction.register(input()).toProps();
    return ImprovementAction.restore({ ...props, status: 'APPROVED', planId: 'plan-1' });
  }

  it('moves an approved action to in progress and records the start date', () => {
    const started = approved().start({ now: startedAt }).toProps();

    expect(started.status).toBe('IN_PROGRESS');
    expect(started.startedAt).toBe(startedAt);
    expect(started.updatedAt).toBe(startedAt);
    expect(started.planId).toBe('plan-1');
  });

  it('leaves the original action untouched', () => {
    const original = approved();
    original.start({ now: startedAt });

    expect(original.toProps().status).toBe('APPROVED');
    expect(original.toProps().startedAt).toBeNull();
  });

  it('rejects an action that is not approved yet', () => {
    expect(() => ImprovementAction.register(input()).start({ now: startedAt })).toThrow(
      InvalidImprovementActionTransitionError,
    );
  });

  it('rejects an action that was already started with its own error', () => {
    const started = approved().start({ now: startedAt });

    expect(() => started.start({ now: new Date('2027-04-06T10:00:00.000Z') })).toThrow(
      ImprovementActionAlreadyStartedError,
    );
  });
});

describe('ImprovementAction.markImplemented and markEvaluated (HU-067)', () => {
  const at = new Date('2027-06-20T16:00:00.000Z');

  function inState(status: 'IN_PROGRESS' | 'IMPLEMENTED' | 'EVALUATED' | 'APPROVED') {
    const props = ImprovementAction.register(input()).toProps();
    return ImprovementAction.restore({
      ...props,
      status,
      planId: 'plan-1',
      startedAt: new Date('2027-04-05T14:00:00.000Z'),
    });
  }

  it('moves an in progress action to implemented keeping its start date', () => {
    const implemented = inState('IN_PROGRESS').markImplemented({ now: at }).toProps();

    expect(implemented.status).toBe('IMPLEMENTED');
    expect(implemented.updatedAt).toBe(at);
    expect(implemented.startedAt).toEqual(new Date('2027-04-05T14:00:00.000Z'));
  });

  it('moves an implemented action to evaluated', () => {
    expect(inState('IMPLEMENTED').markEvaluated({ now: at }).toProps().status).toBe('EVALUATED');
  });

  it('leaves the original action untouched', () => {
    const original = inState('IN_PROGRESS');
    original.markImplemented({ now: at });

    expect(original.status).toBe('IN_PROGRESS');
  });

  it.each(['APPROVED', 'IMPLEMENTED', 'EVALUATED'] as const)(
    'rejects implementing an action that is %s',
    (status) => {
      expect(() => inState(status).markImplemented({ now: at })).toThrow(
        InvalidImprovementActionTransitionError,
      );
    },
  );

  it.each(['APPROVED', 'IN_PROGRESS', 'EVALUATED'] as const)(
    'rejects evaluating an action that is %s',
    (status) => {
      expect(() => inState(status).markEvaluated({ now: at })).toThrow(
        InvalidImprovementActionTransitionError,
      );
    },
  );
});
