import type { MyPermissionGrant } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { FLOW_TOURS } from '../content/flow-tours';
import { getFlowToursForScreen } from './flow-tours-for-screen';
import { toFlowSteps } from './to-flow-steps';

const PRESIDENT: readonly MyPermissionGrant[] = [{ code: 'instrumento.aprobar', scope: 'GLOBAL' }];

describe('getFlowToursForScreen (HU-095, CA7)', () => {
  it('returns the flows of the exact route', () => {
    expect(getFlowToursForScreen('/mis-cursos').map((tour) => tour.id)).toEqual(['F1']);
    expect(getFlowToursForScreen('/resultados').map((tour) => tour.id)).toEqual(['F2', 'F4']);
    expect(getFlowToursForScreen('/planes-mejora').map((tour) => tour.id)).toEqual(['F2']);
  });

  it('returns nothing for a route without flows or a partial match', () => {
    expect(getFlowToursForScreen('/usuarios')).toEqual([]);
    expect(getFlowToursForScreen('/mis-cursos/x')).toEqual([]);
  });

  it('offers a flow on each of the eight screens of the plan', () => {
    const screens = [
      '/mis-cursos',
      '/cursos-semestre',
      '/instrumentos-por-aprobar',
      '/mediciones-por-revisar',
      '/resultados',
      '/planes-mejora',
      '/sesiones',
      '/ejecuciones',
    ];
    for (const screen of screens) {
      expect(getFlowToursForScreen(screen).length, screen).toBeGreaterThan(0);
    }
  });
});

describe('toFlowSteps', () => {
  const f1 = FLOW_TOURS.find((tour) => tour.id === 'F1');

  it('adds a lane to every step and marks only the steps the user does', () => {
    expect(f1).toBeDefined();
    const steps = toFlowSteps(f1!, 'PRESIDENT', PRESIDENT);

    expect(steps).toHaveLength(f1!.steps.length);
    expect(steps.every((step) => step.lane && step.lane.roles.length > 0)).toBe(true);
    const approve = steps.find((step) => step.id === 'approve-instrument');
    expect(approve?.lane).toEqual({ roles: ['Presidente del Comité'], isYours: true });
    expect(approve?.target.kind).toBe('nav');
    const create = steps.find((step) => step.id === 'create-instrument');
    expect(create?.lane?.isYours).toBe(false);
  });

  it('centers the steps of other roles and drops their requirement', () => {
    const steps = toFlowSteps(f1!, 'PRESIDENT', PRESIDENT);
    const other = steps.find((step) => step.id === 'create-instrument');

    expect(other?.target).toEqual({ kind: 'center' });
    expect(other?.requires).toBeUndefined();
  });

  it('never carries requirement chips', () => {
    expect(toFlowSteps(f1!, 'ADMINISTRATOR', []).every((step) => step.needs.length === 0)).toBe(
      true,
    );
  });
});
