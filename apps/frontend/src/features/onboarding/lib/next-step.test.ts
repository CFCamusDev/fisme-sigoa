import type { MyPermissionGrant, OnboardingMilestoneDto } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { resolveNextStep } from './next-step';

const PRESIDENT: readonly MyPermissionGrant[] = [
  { code: 'instrumento.aprobar', scope: 'GLOBAL' },
  { code: 'medicion.revisar', scope: 'GLOBAL' },
  { code: 'comite.ver', scope: 'GLOBAL' },
  { code: 'catalogo.ver', scope: 'GLOBAL' },
];
const ADMIN: readonly MyPermissionGrant[] = [
  { code: 'parametro.editar', scope: 'GLOBAL' },
  { code: 'parametro.ver', scope: 'GLOBAL' },
];

const milestone = (
  key: OnboardingMilestoneDto['key'],
  done: boolean,
  count?: number,
): OnboardingMilestoneDto => (count === undefined ? { key, done } : { key, done, count });

describe('resolveNextStep (HU-095, CA6)', () => {
  it('picks the first pending milestone with an allowed link', () => {
    const result = resolveNextStep({
      profile: 'ADMINISTRATOR',
      grants: ADMIN,
      milestones: [
        milestone('SEMESTER_CURRENT', true),
        milestone('PARAMETERS_CURRENT', false),
        // Sin `usuario.ver` no hay enlace: se salta aunque esté pendiente.
        milestone('TEACHER_ACCOUNTS', false),
      ],
    });

    expect(result.next?.key).toBe('PARAMETERS_CURRENT');
    expect(result.next?.goToLabel).toBe('Ir a Parámetros');
    expect(result.upToDate).toBe(false);
  });

  it('lists the president queues with work and does not repeat the next step', () => {
    const result = resolveNextStep({
      profile: 'PRESIDENT',
      grants: PRESIDENT,
      milestones: [
        milestone('COMMITTEE_CURRENT', true),
        milestone('CATALOG_CURRENT', true),
        milestone('INSTRUMENTS_PENDING', false, 2),
        milestone('MEASUREMENTS_PENDING', false, 4),
      ],
    });

    expect(result.next?.key).toBe('INSTRUMENTS_PENDING');
    expect(result.queues.map((row) => [row.key, row.count])).toEqual([['MEASUREMENTS_PENDING', 4]]);
  });

  it('returns up to date when nothing is pending', () => {
    const result = resolveNextStep({
      profile: 'PRESIDENT',
      grants: PRESIDENT,
      milestones: [
        milestone('COMMITTEE_CURRENT', true),
        milestone('INSTRUMENTS_PENDING', true, 0),
        milestone('MEASUREMENTS_PENDING', true, 0),
      ],
    });

    expect(result).toEqual({ next: null, queues: [], upToDate: true });
  });

  it('returns up to date with no milestones', () => {
    expect(resolveNextStep({ profile: 'READER', grants: [], milestones: [] }).upToDate).toBe(true);
  });

  it('includes the teacher milestones for a user who is also a teacher', () => {
    const result = resolveNextStep({
      profile: 'ADMINISTRATOR',
      secondary: 'TEACHER',
      grants: [...ADMIN, { code: 'instrumento.editar', scope: 'OWN' }],
      milestones: [milestone('SEMESTER_CURRENT', true), milestone('MY_OFFERING', false, 0)],
    });

    expect(result.next?.key).toBe('MY_OFFERING');
  });
});
