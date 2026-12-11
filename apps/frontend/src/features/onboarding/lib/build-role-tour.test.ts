import type { MyPermissionGrant } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import type { RoleTour, RoleTourStep, TourProfile } from '../content/types';
import { buildRoleTour, MAX_TOUR_STEPS, type MilestoneProgress } from './build-role-tour';

const step = (id: string, extra: Partial<RoleTourStep> = {}): RoleTourStep => ({
  id,
  target: { kind: 'center' },
  title: id,
  text: id,
  ...extra,
});

const help = step('help', { target: { kind: 'region', name: 'help-menu' } });

function tours(steps: readonly RoleTourStep[]): Record<TourProfile, RoleTour> {
  const tour = (profile: TourProfile): RoleTour => ({ profile, steps });
  return {
    ADMINISTRATOR: tour('ADMINISTRATOR'),
    PRESIDENT: tour('PRESIDENT'),
    MEMBER: tour('MEMBER'),
    TEACHER: tour('TEACHER'),
    READER: tour('READER'),
  };
}

const grants: readonly MyPermissionGrant[] = [{ code: 'academico.ver', scope: 'OWN' }];

describe('buildRoleTour', () => {
  it('drops steps whose permission the user lacks', () => {
    const content = tours([
      step('welcome'),
      step('courses', { requires: { permission: 'academico.ver', scope: 'OWN' } }),
      step('backups', { requires: { permission: 'backup.descargar', scope: 'GLOBAL' } }),
      help,
    ]);
    const built = buildRoleTour({ tours: content, profile: 'READER', grants });
    expect(built.steps.map((s) => s.id)).toEqual(['welcome', 'courses', 'help']);
  });

  it('requires a global grant when the step asks for global scope', () => {
    const content = tours([
      step('x', { requires: { permission: 'academico.ver', scope: 'GLOBAL' } }),
    ]);
    expect(buildRoleTour({ tours: content, profile: 'READER', grants }).steps).toHaveLength(0);
  });

  it('caps at eight steps', () => {
    const many = Array.from({ length: 12 }, (_, i) => step(`s${i}`));
    const built = buildRoleTour({ tours: tours(many), profile: 'READER', grants });
    expect(built.steps).toHaveLength(MAX_TOUR_STEPS);
  });

  it('replaces the closing help step with the teacher step for two profiles', () => {
    const eight = [...Array.from({ length: 7 }, (_, i) => step(`s${i}`)), help];
    const built = buildRoleTour({
      tours: tours(eight),
      profile: 'MEMBER',
      secondary: 'TEACHER',
      grants,
    });
    expect(built.steps).toHaveLength(8);
    expect(built.steps.at(-1)?.id).toBe('also-teacher');
    expect(built.steps.some((s) => s.id === 'help')).toBe(false);
  });

  it('draws requirements only when real progress is available', () => {
    const content = tours([step('s', { needs: ['SEMESTER_CURRENT', 'COMMITTEE_CURRENT'] })]);
    const without = buildRoleTour({ tours: content, profile: 'READER', grants });
    expect(without.steps[0]?.needs).toEqual([]);

    const progress: MilestoneProgress = new Map([['SEMESTER_CURRENT', 'DONE']]);
    const withProgress = buildRoleTour({ tours: content, profile: 'READER', grants, progress });
    expect(withProgress.steps[0]?.needs).toEqual([{ key: 'SEMESTER_CURRENT', done: true }]);
  });
});
