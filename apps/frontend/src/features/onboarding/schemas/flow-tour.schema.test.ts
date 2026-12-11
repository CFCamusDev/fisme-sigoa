import type { MyPermissionGrant } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { NAV_GROUPS } from '@/components/layout/nav-items';
import { FLOW_TOURS } from '../content/flow-tours';
import { resolveFlowTour } from '../lib/resolve-flow-tour';
import { flowTourSchema, flowTourStepSchema } from './flow-tour.schema';

const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);
const PRESIDENT: readonly MyPermissionGrant[] = [
  { code: 'instrumento.aprobar', scope: 'GLOBAL' },
  { code: 'medicion.revisar', scope: 'GLOBAL' },
  { code: 'resultado.ver', scope: 'GLOBAL' },
];

describe('flow tour content', () => {
  it('validates the five flow tours', () => {
    expect(FLOW_TOURS.map((tour) => tour.id)).toEqual(['F1', 'F2', 'F3', 'F4', 'F5']);
    for (const tour of FLOW_TOURS) {
      const parsed = flowTourSchema.safeParse(tour);
      expect(parsed.error?.issues ?? [], tour.id).toEqual([]);
    }
  });

  it('offers each flow only from screens that exist in the menu', () => {
    for (const tour of FLOW_TOURS) {
      for (const screen of tour.screens) {
        expect(
          NAV_ITEMS.some((item) => item.href === screen),
          `${tour.id} -> ${screen}`,
        ).toBe(true);
      }
    }
  });

  it('requires the nav item permission on every highlighted step', () => {
    for (const tour of FLOW_TOURS) {
      for (const step of tour.steps) {
        if (step.target.kind !== 'nav') continue;
        const href = step.target.href;
        const item = NAV_ITEMS.find((candidate) => candidate.href === href);
        expect(item, `${tour.id}/${step.id}`).toBeDefined();
        if (!item?.permission) continue;
        if (href === '/mis-cursos') {
          expect(step.requires).toEqual({ permission: 'instrumento.editar', scope: 'OWN' });
        } else {
          expect(step.requires).toEqual({
            permission: item.permission,
            scope: item.scope ?? 'GLOBAL',
          });
        }
      }
    }
  });

  it('rejects fixed parameter figures and unknown roles', () => {
    const base = FLOW_TOURS[0]!.steps[0]!;
    expect(flowTourStepSchema.safeParse({ ...base, text: 'La meta es 70%' }).success).toBe(false);
    expect(flowTourStepSchema.safeParse({ ...base, roles: ['DEAN'] }).success).toBe(false);
  });

  it("marks other roles' steps as centered without link", () => {
    const measure = FLOW_TOURS[0]!;
    const steps = resolveFlowTour(measure, 'PRESIDENT', PRESIDENT);

    const byId = Object.fromEntries(steps.map((step) => [step.id, step]));
    expect(byId['approve-instrument']?.isYours).toBe(true);
    expect(byId['approve-instrument']?.target).toEqual({
      kind: 'nav',
      href: '/instrumentos-por-aprobar',
    });
    for (const id of ['open-course', 'create-instrument', 'register-measurement']) {
      expect(byId[id]?.isYours, id).toBe(false);
      expect(byId[id]?.target, id).toEqual({ kind: 'center' });
      expect(byId[id]?.requires, id).toBeUndefined();
    }
  });

  it('centers a step of the own role when the screen is not reachable', () => {
    const measure = FLOW_TOURS[0]!;
    const steps = resolveFlowTour(measure, 'PRESIDENT', [
      { code: 'instrumento.aprobar', scope: 'GLOBAL' },
    ]);
    const results = steps.find((step) => step.id === 'see-results');
    expect(results?.isYours).toBe(true);
    expect(results?.target).toEqual({ kind: 'center' });
  });

  it('includes the teacher steps for a second teacher profile', () => {
    const measure = FLOW_TOURS[0]!;
    const steps = resolveFlowTour(
      measure,
      'MEMBER',
      [{ code: 'instrumento.editar', scope: 'OWN' }],
      'TEACHER',
    );
    expect(steps.find((step) => step.id === 'create-instrument')?.isYours).toBe(true);
    expect(steps.find((step) => step.id === 'create-instrument')?.target.kind).toBe('nav');
  });
});
