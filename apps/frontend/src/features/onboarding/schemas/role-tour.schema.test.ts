import { describe, expect, it } from 'vitest';
import { NAV_GROUPS, type NavItem } from '@/components/layout/nav-items';
import { ROLE_TOURS } from '../content/role-tours';
import { MAX_TOUR_STEPS } from '../lib/build-role-tour';
import { roleTourSchema, roleTourStepSchema } from './role-tour.schema';

const NAV_ITEMS: readonly NavItem[] = NAV_GROUPS.flatMap((group) => group.items);
const tours = Object.entries(ROLE_TOURS);

describe('role tour content', () => {
  it.each(tours)('validates the %s tour against its schema', (profile, tour) => {
    const parsed = roleTourSchema.safeParse(tour);
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(tour.profile).toBe(profile);
    expect(tour.steps.length).toBeLessThanOrEqual(MAX_TOUR_STEPS);
  });

  it.each(tours)('validates every %s destination against NAV_GROUPS', (_profile, tour) => {
    const navSteps = tour.steps.flatMap((step) => (step.target.kind === 'nav' ? [step] : []));
    expect(navSteps.length).toBeGreaterThan(0);
    for (const step of navSteps) {
      const href = step.target.kind === 'nav' ? step.target.href : '';
      const item = NAV_ITEMS.find((candidate) => candidate.href === href);
      expect(item, `${step.id} -> ${href}`).toBeDefined();
    }
  });

  it.each(tours)('requires the same permission as the nav item in %s', (_profile, tour) => {
    for (const step of tour.steps) {
      if (step.target.kind !== 'nav') continue;
      const href = step.target.href;
      const item = NAV_ITEMS.find((candidate) => candidate.href === href);
      if (!item?.permission) continue;
      expect(step.requires, step.id).toBeDefined();
      if (href === '/mis-cursos') {
        // D9: «Mis cursos» solo aparece a quien tiene instrumentos propios.
        expect(step.requires).toEqual({ permission: 'instrumento.editar', scope: 'OWN' });
      } else {
        expect(step.requires).toEqual({
          permission: item.permission,
          scope: item.scope ?? 'GLOBAL',
        });
      }
    }
  });

  it.each(tours)('opens with a centered step and keeps help last in %s', (_profile, tour) => {
    expect(tour.steps[0]?.target.kind).toBe('center');
    const helpIndexes = tour.steps.flatMap((step, index) =>
      step.target.kind === 'region' ? [index] : [],
    );
    expect(helpIndexes.every((index) => index === tour.steps.length - 1)).toBe(true);
    const ids = tour.steps.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('rejects fixed parameter figures in texts', () => {
    const base = ROLE_TOURS.READER.steps[0]!;
    for (const text of ['La meta es 70%', 'Meta de 0.7 por AG', 'Vale 14 puntos']) {
      expect(roleTourStepSchema.safeParse({ ...base, text }).success).toBe(false);
    }
    expect(roleTourStepSchema.safeParse({ ...base, text: 'Usa la meta vigente.' }).success).toBe(
      true,
    );
  });

  it('keeps Director and Member tours different', () => {
    const director = ROLE_TOURS.READER.steps.map((step) => step.id);
    const member = ROLE_TOURS.MEMBER.steps.map((step) => step.id);
    expect(director).not.toEqual(member);
    expect(director).not.toContain('sessions');
    expect(member).toContain('sessions');
    const directorTargets = ROLE_TOURS.READER.steps.map((step) => JSON.stringify(step.target));
    expect(directorTargets).not.toContain(JSON.stringify({ kind: 'nav', href: '/mis-cursos' }));
  });

  it('shows My courses only in the teacher tour', () => {
    for (const [profile, tour] of tours) {
      const hasMyCourses = tour.steps.some(
        (step) => step.target.kind === 'nav' && step.target.href === '/mis-cursos',
      );
      expect(hasMyCourses, profile).toBe(profile === 'TEACHER');
    }
  });

  describe('teacher progress step (HU-095, T-095-26)', () => {
    const progress = ROLE_TOURS.TEACHER.steps.find((candidate) => candidate.id === 'dashboard');

    it('names the dashboard states and does not present returned as a state', () => {
      expect(progress?.text).toContain('Mis mediciones por estado');
      for (const label of ['En ejecución', 'Enviada', 'Revisada']) {
        expect(progress?.text).toContain(label);
      }
      expect(progress?.text).not.toMatch(/enviadas, revisadas o devueltas/);
    });

    it('has no fixed parameter figures', () => {
      expect(progress?.text).not.toMatch(/\d/);
    });
  });
});

describe('welcome steps (HU-095, T-095-29)', () => {
  it.each(tours)('%s welcome says the role, the order and what is needed before', (_p, tour) => {
    const welcome = tour.steps.find((candidate) => candidate.id === 'welcome');

    expect(welcome?.target.kind).toBe('center');
    expect(welcome?.text).toMatch(/orden|primero/i);
    expect(welcome?.text).toMatch(/Antes necesitas/);
  });

  it.each(tours)('%s closes by pointing to the help menu', (_p, tour) => {
    const closing = tour.steps.at(-1);

    expect(closing?.target).toEqual({ kind: 'region', name: 'help-menu' });
    expect(closing?.text).toContain('Ayuda');
  });
});
