import type { MyPermissionGrant } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { FLOW_TOURS } from '../content/flow-tours';
import type { FlowTour } from '../content/types';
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

  it('adds a lane with who does it and where, and marks only the steps the user does', () => {
    expect(f1).toBeDefined();
    const steps = toFlowSteps(f1!, 'PRESIDENT', PRESIDENT);

    expect(steps).toHaveLength(f1!.steps.length);
    const approve = steps.find((step) => step.id === 'approve-instrument');
    expect(approve?.lane).toEqual({
      roles: ['Presidente del Comité'],
      isYours: true,
      where: 'Instrumentos por aprobar',
    });
    expect(approve?.target.kind).toBe('nav');
    const create = steps.find((step) => step.id === 'create-instrument');
    expect(create?.lane?.isYours).toBe(false);
  });

  it('keeps opensNext on the resolved step', () => {
    const teacher: readonly MyPermissionGrant[] = [{ code: 'instrumento.editar', scope: 'OWN' }];
    const steps = toFlowSteps(f1!, 'TEACHER', teacher);
    expect(steps.find((step) => step.id === 'my-courses')?.opensNext).toBe(true);
    expect(steps.find((step) => step.id === 'open-measurement')?.opensNext).toBe(true);
    expect(steps.find((step) => step.id === 'create-instrument')?.opensNext).toBeUndefined();
  });

  it('keeps the container and uses emptyText for container and preview', () => {
    const tour: FlowTour = {
      id: 'F9',
      title: 'Prueba',
      screens: ['/sesiones'],
      steps: [
        {
          id: 'a',
          roles: ['EVERYONE'],
          title: 'Paso',
          text: 'Con datos.',
          kind: 'step',
          screen: '/sesiones',
          anchor: 'sessions-survey-button',
          container: 'sessions-list',
          preview: { id: 'row-actions-sessions' },
          emptyText: 'Sin datos.',
        },
        {
          id: 'b',
          roles: ['EVERYONE'],
          title: 'Otro',
          text: 'Texto.',
          kind: 'step',
          screen: '/sesiones',
        },
      ],
    };
    const [first, second] = toFlowSteps(tour, 'PRESIDENT', PRESIDENT, undefined, {
      currentPath: '/sesiones',
    });

    expect(first?.preview).toEqual({ id: 'row-actions-sessions' });
    expect(first?.text).toBe('Con datos.');
    expect(first?.emptyText).toBe('Sin datos.');
    expect(first?.container).toBe('sessions-list');
    expect(second?.container).toBeUndefined();
    expect(second?.preview).toBeUndefined();
    expect(second?.emptyText).toBeUndefined();
  });

  it('never links a screen the user cannot open', () => {
    const steps = toFlowSteps(f1!, 'PRESIDENT', PRESIDENT);
    const other = steps.find((step) => step.id === 'create-instrument');

    expect(other?.target).toEqual({ kind: 'center' });
    expect(other?.requires).toBeUndefined();
  });

  it('highlights the menu link with go-to for another screen the user can open', () => {
    const steps = toFlowSteps(f1!, 'ADMINISTRATOR', [{ code: 'academico.ver', scope: 'GLOBAL' }]);
    const open = steps.find((step) => step.id === 'open-course');

    expect(open?.target).toEqual({ kind: 'nav', href: '/cursos-semestre' });
  });

  it('shows who does it, where and its status without inventing one', () => {
    const flow = {
      id: 'F9',
      title: 'Prueba',
      screens: ['/instrumentos-por-aprobar'],
      steps: [
        {
          id: 'approve',
          roles: ['PRESIDENT'],
          title: 'Aprobar',
          text: 'Aprueba.',
          screen: '/instrumentos-por-aprobar',
          status: {
            key: 'INSTRUMENTS_PENDING',
            done: 'No hay instrumentos esperando aprobación',
            pending: 'Hay instrumentos esperando aprobación',
          },
        },
      ],
    } as const;

    const pending = toFlowSteps(flow, 'PRESIDENT', PRESIDENT, undefined, {
      progress: new Map([['INSTRUMENTS_PENDING', 'PENDING']]),
    });
    const absent = toFlowSteps(flow, 'PRESIDENT', PRESIDENT, undefined, { progress: new Map() });

    expect(pending[0]?.status).toBe('Hay instrumentos esperando aprobación');
    expect(absent[0]?.status).toBeUndefined();
  });

  it('never carries requirement chips', () => {
    expect(toFlowSteps(f1!, 'ADMINISTRATOR', []).every((step) => step.needs.length === 0)).toBe(
      true,
    );
  });
});
