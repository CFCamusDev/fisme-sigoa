import { ONBOARDING_MILESTONE_KEYS, onboardingMilestoneSchema } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import {
  MILESTONE_RULES,
  isMilestoneDone,
  resolveVisibleMilestones,
  toMilestoneDto,
  type EffectiveGrant,
} from './onboarding-milestones.js';

const global = (code: string): EffectiveGrant => ({ code, scope: 'GLOBAL' });
const own = (code: string): EffectiveGrant => ({ code, scope: 'OWN' });

describe('onboarding milestone policy (HU-095)', () => {
  it('defines a rule for every key of the contract', () => {
    expect(Object.keys(MILESTONE_RULES).sort()).toEqual([...ONBOARDING_MILESTONE_KEYS].sort());
  });

  it('shows only the milestones the grants allow, in the contract order', () => {
    const keys = resolveVisibleMilestones([
      global('resultado.ver'),
      global('parametro.ver'),
      global('instrumento.aprobar'),
    ]);

    expect(keys).toEqual([
      'SEMESTER_CURRENT',
      'PARAMETERS_CURRENT',
      'RESPONSE_SCALE',
      'INSTRUMENTS_PENDING',
      'UNMET_WITHOUT_ACTION',
      'RESULTS_AVAILABLE',
    ]);
  });

  it('does not give own-scope milestones to a global actor', () => {
    const keys = resolveVisibleMilestones([
      global('instrumento.editar'),
      global('accion_mejora.ver'),
    ]);

    expect(keys).toEqual([]);
  });

  it('does not give global milestones to a teacher', () => {
    const keys = resolveVisibleMilestones([
      own('instrumento.editar'),
      own('academico.ver'),
      own('resultado.ver'),
      own('parametro.ver'),
    ]);

    expect(keys).toEqual([
      'MY_OFFERING',
      'MY_INSTRUMENT_SENT',
      'MY_INSTRUMENT_APPROVED',
      'MY_MEASUREMENT_SENT',
      'MY_MEASUREMENT_REVIEWED',
    ]);
  });

  it('returns nothing without grants', () => {
    expect(resolveVisibleMilestones([])).toEqual([]);
  });

  it('marks queue milestones done only when none are pending', () => {
    expect(isMilestoneDone('INSTRUMENTS_PENDING', 0)).toBe(true);
    expect(isMilestoneDone('INSTRUMENTS_PENDING', 2)).toBe(false);
    expect(isMilestoneDone('MY_ACTIONS_PENDING', 0)).toBe(true);
    expect(isMilestoneDone('UNMET_WITHOUT_ACTION', 1)).toBe(false);
  });

  it('marks the rest done with at least one record', () => {
    expect(isMilestoneDone('SEMESTER_CURRENT', 0)).toBe(false);
    expect(isMilestoneDone('SEMESTER_CURRENT', 1)).toBe(true);
    expect(isMilestoneDone('MY_OFFERING', 3)).toBe(true);
  });

  it('adds the count only to the milestones that show it', () => {
    expect(toMilestoneDto('INSTRUMENTS_PENDING', 4)).toEqual({
      key: 'INSTRUMENTS_PENDING',
      done: false,
      count: 4,
    });
    expect(toMilestoneDto('SEMESTER_CURRENT', 1)).toEqual({ key: 'SEMESTER_CURRENT', done: true });
  });

  it('never exposes parameter values: every dto only has key, done and count', () => {
    for (const key of ONBOARDING_MILESTONE_KEYS) {
      const dto = toMilestoneDto(key, 7);
      expect(Object.keys(dto).every((field) => ['key', 'done', 'count'].includes(field))).toBe(
        true,
      );
      expect(onboardingMilestoneSchema.safeParse(dto).success).toBe(true);
    }
  });
});
