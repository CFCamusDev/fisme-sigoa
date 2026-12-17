import { describe, expect, it } from 'vitest';
import {
  ImprovementPlanResolutionNotEligibleError,
  InvalidImprovementPlanError,
  InvalidImprovementPlanTransitionError,
} from '../errors/improvement-errors.js';
import { type CreateImprovementPlanInput, ImprovementPlan } from './improvement-plan.js';

const now = new Date('2027-04-01T10:00:00.000Z');
const submittedAt = new Date('2027-04-05T12:00:00.000Z');
const approvedAt = new Date('2027-04-10T15:30:00.000Z');

function createInput(
  overrides: Partial<CreateImprovementPlanInput> = {},
): CreateImprovementPlanInput {
  return {
    id: 'plan-1',
    programId: 'program-1',
    year: 2027,
    actionIds: ['action-1', 'action-2'],
    createdBy: 'user-1',
    now,
    ...overrides,
  };
}

describe('ImprovementPlan (HU-065)', () => {
  it('creates a draft plan for the year from identified actions', () => {
    const plan = ImprovementPlan.create(createInput());
    const snap = plan.snapshot();

    expect(snap).toEqual({
      id: 'plan-1',
      programId: 'program-1',
      year: 2027,
      status: 'DRAFT',
      resolutionId: null,
      submittedAt: null,
      approvedAt: null,
      createdBy: 'user-1',
      createdAt: now,
      updatedAt: now,
      actionIds: ['action-1', 'action-2'],
    });

    // El snapshot devuelve una copia independiente de la lista de acciones.
    (snap.actionIds as string[]).push('action-3');
    expect(plan.snapshot().actionIds).toEqual(['action-1', 'action-2']);
  });

  it.each([
    ['year below range', { year: 1999 }],
    ['year above range', { year: 2101 }],
    ['non-integer year', { year: 2027.5 }],
    ['empty actions', { actionIds: [] }],
    ['blank action id', { actionIds: ['  '] }],
    ['repeated actions', { actionIds: ['action-1', 'action-1'] }],
  ] as const)('rejects creation with %s', (_label, override) => {
    expect(() => ImprovementPlan.create(createInput(override))).toThrow(
      InvalidImprovementPlanError,
    );
  });

  it('submits a draft plan for approval and rejects invalid submissions', () => {
    const draft = ImprovementPlan.create(createInput());
    expect(() => draft.submitForApproval({ resolutionId: '  ', now: submittedAt })).toThrow(
      ImprovementPlanResolutionNotEligibleError,
    );

    const pending = draft.submitForApproval({ resolutionId: 'res-1', now: submittedAt });
    expect(pending.snapshot()).toMatchObject({
      status: 'PENDING_APPROVAL',
      resolutionId: 'res-1',
      submittedAt,
      approvedAt: null,
      updatedAt: submittedAt,
    });

    expect(() => pending.submitForApproval({ resolutionId: 'res-2', now: submittedAt })).toThrow(
      InvalidImprovementPlanTransitionError,
    );
  });

  it('approves the plan when its resolution is approved', () => {
    const draft = ImprovementPlan.create(createInput());
    expect(() => draft.approve({ now: approvedAt })).toThrow(InvalidImprovementPlanTransitionError);

    const pending = draft.submitForApproval({ resolutionId: 'res-1', now: submittedAt });
    const approved = pending.approve({ now: approvedAt });

    expect(approved.snapshot()).toMatchObject({
      status: 'APPROVED',
      resolutionId: 'res-1',
      submittedAt,
      approvedAt,
      updatedAt: approvedAt,
    });

    expect(() => approved.approve({ now: approvedAt })).toThrow(
      InvalidImprovementPlanTransitionError,
    );
  });

  it('rejects approving a restored pending plan without resolutionId', () => {
    const broken = ImprovementPlan.restore({
      id: 'plan-broken',
      programId: 'program-1',
      year: 2027,
      status: 'PENDING_APPROVAL',
      resolutionId: null,
      submittedAt,
      approvedAt: null,
      createdBy: 'user-1',
      createdAt: now,
      updatedAt: submittedAt,
      actionIds: ['action-1'],
    });

    expect(() => broken.approve({ now: approvedAt })).toThrow(
      ImprovementPlanResolutionNotEligibleError,
    );
  });

  it('close() rejects plans that are not in follow-up and closes plans in follow-up', () => {
    const draft = ImprovementPlan.create(createInput());
    expect(() => draft.close({ now: approvedAt })).toThrow(InvalidImprovementPlanTransitionError);

    const approved = draft
      .submitForApproval({ resolutionId: 'res-1', now: submittedAt })
      .approve({ now: approvedAt });
    expect(() => approved.close({ now: approvedAt })).toThrow(
      InvalidImprovementPlanTransitionError,
    );

    const inFollowUp = approved.startFollowUp({ now: approvedAt });
    const closedAt = new Date('2027-07-01T12:00:00.000Z');
    const closed = inFollowUp.close({ now: closedAt });

    expect(closed.snapshot()).toMatchObject({
      status: 'CLOSED',
      updatedAt: closedAt,
    });
    expect(() => closed.close({ now: closedAt })).toThrow(InvalidImprovementPlanTransitionError);
  });
});
