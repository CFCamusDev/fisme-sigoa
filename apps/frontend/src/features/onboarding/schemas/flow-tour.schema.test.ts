import type { MyPermissionGrant } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { NAV_GROUPS } from '@/components/layout/nav-items';
import { FLOW_TOURS } from '../content/flow-tours';
import { PAGE_ANCHORS, PAGE_SCREEN_LABELS } from '../content/page-anchors';
import { TOUR_PREVIEWS } from '../content/tour-previews';
import type { FlowTour, FlowTourStep } from '../content/types';
import { resolveFlowTour } from '../lib/resolve-flow-tour';
import { flowTourSchema, flowTourStepSchema, MAX_FLOW_STEPS } from './flow-tour.schema';

const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);
const PRESIDENT: readonly MyPermissionGrant[] = [
  { code: 'instrumento.aprobar', scope: 'GLOBAL' },
  { code: 'medicion.revisar', scope: 'GLOBAL' },
  { code: 'resultado.ver', scope: 'GLOBAL' },
];

const step = (overrides: Partial<FlowTourStep> & Pick<FlowTourStep, 'id'>): FlowTourStep => ({
  roles: ['PRESIDENT'],
  title: 'Paso',
  text: 'Texto del paso.',
  ...overrides,
});

const tour = (steps: readonly FlowTourStep[], screens = ['/resultados']): FlowTour => ({
  id: 'F9',
  title: 'Prueba',
  screens,
  steps,
});

const intro = step({ id: 'intro', kind: 'intro', roles: ['EVERYONE'] });
const closing = step({ id: 'closing', kind: 'closing', roles: ['EVERYONE'] });

describe('flow tour content', () => {
  it('validates the five flow tours', () => {
    expect(FLOW_TOURS.map((flow) => flow.id)).toEqual(['F1', 'F2', 'F3', 'F4', 'F5']);
    for (const flow of FLOW_TOURS) {
      const parsed = flowTourSchema.safeParse(flow);
      expect(parsed.error?.issues ?? [], flow.id).toEqual([]);
    }
  });

  it('offers each flow only from screens that exist in the menu or are known routes', () => {
    for (const flow of FLOW_TOURS) {
      for (const screen of flow.screens) {
        const known =
          NAV_ITEMS.some((item) => item.href === screen) || screen in PAGE_SCREEN_LABELS;
        expect(known, `${flow.id} -> ${screen}`).toBe(true);
      }
    }
  });

  it('rejects fixed parameter figures and unknown roles', () => {
    const base = FLOW_TOURS[0]!.steps[0]!;
    expect(flowTourStepSchema.safeParse({ ...base, text: 'La meta es 70%' }).success).toBe(false);
    expect(flowTourStepSchema.safeParse({ ...base, roles: ['DEAN'] }).success).toBe(false);
  });
});

describe('flow tour contract (HU-095, D13)', () => {
  it('allows up to nine steps', () => {
    const many = Array.from({ length: MAX_FLOW_STEPS + 1 }, (_, index) =>
      step({ id: `s${index}`, screen: '/resultados' }),
    );
    expect(flowTourSchema.safeParse(tour(many)).success).toBe(false);
    expect(flowTourSchema.safeParse(tour(many.slice(0, MAX_FLOW_STEPS))).success).toBe(true);
  });

  it('only intro and closing are centered', () => {
    const body = step({ id: 'body', screen: '/resultados' });
    expect(flowTourSchema.safeParse(tour([intro, body, closing])).success).toBe(true);
    const loose = step({ id: 'loose', kind: 'step' });
    expect(flowTourSchema.safeParse(tour([intro, loose, closing])).success).toBe(false);
    const introWithScreen = step({ id: 'intro2', kind: 'intro', screen: '/resultados' });
    expect(flowTourSchema.safeParse(tour([introWithScreen, body, closing])).success).toBe(false);
    const noScreen = step({ id: 'noscreen' });
    expect(flowTourSchema.safeParse(tour([intro, noScreen, closing])).success).toBe(false);
    expect(
      flowTourSchema.safeParse(tour([closing, step({ id: 'a', screen: '/resultados' })])).success,
    ).toBe(false);
    expect(
      flowTourSchema.safeParse(tour([step({ id: 'a', screen: '/resultados' }), intro])).success,
    ).toBe(false);
  });

  it('every anchor exists and belongs to the step screen', () => {
    const ok = step({ id: 'ok', screen: '/resultados', anchor: 'results-list' });
    expect(flowTourSchema.safeParse(tour([intro, ok, closing])).success).toBe(true);

    const wrongScreen = step({ id: 'bad', screen: '/sesiones', anchor: 'results-list' });
    expect(
      flowTourSchema.safeParse(tour([intro, wrongScreen, closing], ['/resultados', '/sesiones']))
        .success,
    ).toBe(false);
    const unknown = { ...ok, anchor: 'does-not-exist' };
    expect(flowTourStepSchema.safeParse(unknown).success).toBe(false);
    for (const [id, anchor] of Object.entries(PAGE_ANCHORS)) {
      expect(anchor.screen.startsWith('/'), id).toBe(true);
    }
  });

  it('opensNext needs a next step on another screen of the flow', () => {
    const screens = ['/resultados', '/sesiones'];
    const opens = step({ id: 'a', screen: '/resultados', opensNext: true });
    const other = step({ id: 'b', screen: '/sesiones' });
    expect(flowTourSchema.safeParse(tour([intro, opens, other, closing], screens)).success).toBe(
      true,
    );
    // Sin paso siguiente con pantalla.
    expect(flowTourSchema.safeParse(tour([intro, opens], screens)).success).toBe(false);
    expect(flowTourSchema.safeParse(tour([intro, opens, closing], screens)).success).toBe(false);
    // Misma pantalla que el paso.
    const same = step({ id: 'c', screen: '/resultados' });
    expect(flowTourSchema.safeParse(tour([intro, opens, same, closing], screens)).success).toBe(
      false,
    );
    // Pantalla del siguiente fuera de screens.
    expect(flowTourSchema.safeParse(tour([intro, opens, other, closing])).success).toBe(false);
  });

  it('a preview belongs to the screen of its step and needs a real anchor', () => {
    const screens = ['/sesiones', '/resultados'];
    const base = {
      id: 'a',
      screen: '/sesiones',
      anchor: 'sessions-survey-button',
      preview: { id: 'row-actions-sessions' },
      emptyText: 'Aquí aparecerá el botón.',
    } as const;
    const ok = step(base);
    expect(flowTourSchema.safeParse(tour([intro, ok, closing], screens)).success).toBe(true);
    // Vista previa de otra pantalla.
    const other = step({ ...base, preview: { id: 'columns-results' } });
    expect(flowTourSchema.safeParse(tour([intro, other, closing], screens)).success).toBe(false);
    // Sin ancla real.
    const { anchor: _anchor, ...withoutAnchor } = base;
    const noAnchor = step(withoutAnchor);
    expect(flowTourSchema.safeParse(tour([intro, noAnchor, closing], screens)).success).toBe(false);
    // La vista previa y su texto van juntos.
    const { emptyText: _emptyText, ...withoutText } = base;
    expect(
      flowTourSchema.safeParse(tour([intro, step(withoutText), closing], screens)).success,
    ).toBe(false);
    const textOnly = step({ id: 'b', screen: '/sesiones', emptyText: 'Sin vista previa.' });
    expect(flowTourSchema.safeParse(tour([intro, textOnly, closing], screens)).success).toBe(false);
    // Una vista previa desconocida se rechaza.
    expect(flowTourStepSchema.safeParse({ ...ok, preview: { id: 'nope' } }).success).toBe(false);
  });

  it('a container belongs to the screen of its step', () => {
    const screens = ['/sesiones', '/resultados'];
    const ok = step({
      id: 'a',
      screen: '/sesiones',
      anchor: 'sessions-survey-button',
      container: 'sessions-list',
      emptyText: 'Aún no hay sesiones.',
    });
    expect(flowTourSchema.safeParse(tour([intro, ok, closing], screens)).success).toBe(true);
    // Contenedor de otra pantalla.
    const other = step({ ...ok, id: 'b', container: 'results-list' });
    expect(flowTourSchema.safeParse(tour([intro, other, closing], screens)).success).toBe(false);
    // Sin ancla real a la que ceder.
    const { anchor: _anchor, ...withoutAnchor } = ok;
    expect(
      flowTourSchema.safeParse(tour([intro, step(withoutAnchor), closing], screens)).success,
    ).toBe(false);
    // El contenedor y su texto van juntos.
    const { emptyText: _emptyText, ...withoutText } = ok;
    expect(
      flowTourSchema.safeParse(tour([intro, step(withoutText), closing], screens)).success,
    ).toBe(false);
  });

  it('every preview item exists in its shape', () => {
    const screens = ['/sesiones'];
    const make = (item: string) =>
      tour(
        [
          intro,
          step({
            id: 'a',
            screen: '/sesiones',
            anchor: 'sessions-survey-button',
            preview: { id: 'row-actions-sessions', item },
            emptyText: 'Aún no hay sesiones.',
          }),
          closing,
        ],
        screens,
      );
    expect(flowTourSchema.safeParse(make('survey')).success).toBe(true);
    expect(flowTourSchema.safeParse(make('nonexistent')).success).toBe(false);
    // Los pasos de los recorridos reales solo nombran elementos que la vista declara.
    for (const flow of FLOW_TOURS) {
      for (const flowStep of flow.steps) {
        if (flowStep.preview?.item) {
          expect(TOUR_PREVIEWS[flowStep.preview.id].items).toContain(flowStep.preview.item);
        }
      }
    }
  });

  it('F1 marks my-courses and open-measurement', () => {
    const f1 = FLOW_TOURS.find((flow) => flow.id === 'F1');
    const marked = f1?.steps.filter((entry) => entry.opensNext).map((entry) => entry.id);
    expect(marked).toEqual(['my-courses', 'open-measurement']);
    const others = FLOW_TOURS.filter((flow) => flow.id !== 'F1').flatMap((flow) => flow.steps);
    expect(others.some((entry) => entry.opensNext)).toBe(false);
  });

  it('every step screen is one of the flow screens', () => {
    const outside = step({ id: 'out', screen: '/sesiones' });
    expect(flowTourSchema.safeParse(tour([intro, outside, closing])).success).toBe(false);
  });

  it('rejects a status without an existing milestone', () => {
    const status = { key: 'NOPE', done: 'Listo', pending: 'Falta' };
    expect(
      flowTourStepSchema.safeParse(step({ id: 's', screen: '/x', status } as never)).success,
    ).toBe(false);
  });
});

describe('resolveFlowTour (HU-095, D13)', () => {
  const measure = FLOW_TOURS[0]!;

  it('keeps the steps of other roles on their screen with a link when the user can open it', () => {
    const steps = resolveFlowTour(measure, 'PRESIDENT', [
      ...PRESIDENT,
      { code: 'academico.ver', scope: 'GLOBAL' },
    ]);
    const byId = Object.fromEntries(steps.map((entry) => [entry.id, entry]));

    expect(byId['approve-instrument']?.isYours).toBe(true);
    expect(byId['approve-instrument']?.target).toEqual({
      kind: 'nav',
      href: '/instrumentos-por-aprobar',
    });
    expect(byId['open-course']?.isYours).toBe(false);
    expect(byId['open-course']?.target).toEqual({ kind: 'nav', href: '/cursos-semestre' });
  });

  it('never links a screen the user cannot open', () => {
    const steps = resolveFlowTour(measure, 'PRESIDENT', PRESIDENT);
    const byId = Object.fromEntries(steps.map((entry) => [entry.id, entry]));

    expect(byId['open-course']?.target).toEqual({ kind: 'center' });
    expect(byId['open-course']?.requires).toBeUndefined();
    expect(byId['create-instrument']?.target).toEqual({ kind: 'center' });
  });

  it('centers a step of the own role when the screen is not reachable', () => {
    const steps = resolveFlowTour(measure, 'PRESIDENT', [
      { code: 'instrumento.aprobar', scope: 'GLOBAL' },
    ]);
    const results = steps.find((entry) => entry.id === 'see-results');

    expect(results?.isYours).toBe(true);
    expect(results?.target).toEqual({ kind: 'center' });
  });

  it('includes the teacher steps for a second teacher profile', () => {
    const steps = resolveFlowTour(
      measure,
      'MEMBER',
      [{ code: 'instrumento.editar', scope: 'OWN' }],
      'TEACHER',
    );

    expect(steps.find((entry) => entry.id === 'my-courses')?.isYours).toBe(true);
    expect(steps.find((entry) => entry.id === 'my-courses')?.target).toEqual({
      kind: 'nav',
      href: '/mis-cursos',
    });
    // La pantalla del instrumento lleva un parámetro: no tiene enlace en el menú.
    expect(steps.find((entry) => entry.id === 'create-instrument')?.target.kind).toBe('center');
  });

  it('highlights the exact place on the current screen and the menu link on another', () => {
    const flow = tour(
      [
        intro,
        step({
          id: 'here',
          screen: '/resultados',
          anchor: 'results-list',
          requires: { permission: 'resultado.ver', scope: 'GLOBAL' },
        }),
        step({
          id: 'there',
          screen: '/sesiones',
          requires: { permission: 'sesion.ver', scope: 'GLOBAL' },
        }),
        closing,
      ],
      ['/resultados', '/sesiones'],
    );
    const steps = resolveFlowTour(
      flow,
      'PRESIDENT',
      [
        { code: 'resultado.ver', scope: 'GLOBAL' },
        { code: 'sesion.ver', scope: 'GLOBAL' },
      ],
      undefined,
      { currentPath: '/resultados' },
    );

    expect(steps.map((entry) => entry.target)).toEqual([
      { kind: 'center' },
      { kind: 'page', anchor: 'results-list' },
      { kind: 'nav', href: '/sesiones' },
      { kind: 'center' },
    ]);
  });

  it('shows the status only when the user receives that milestone', () => {
    const flow = tour([
      intro,
      step({
        id: 'approve',
        screen: '/resultados',
        status: {
          key: 'INSTRUMENTS_PENDING',
          done: 'No hay nada pendiente',
          pending: 'Hay algo pendiente',
        },
      }),
      closing,
    ]);
    const withHito = resolveFlowTour(flow, 'PRESIDENT', PRESIDENT, undefined, {
      progress: new Map([['INSTRUMENTS_PENDING', 'PENDING']]),
    });
    const withoutHito = resolveFlowTour(flow, 'PRESIDENT', PRESIDENT, undefined, {
      progress: new Map(),
    });

    expect(withHito[1]?.status).toBe('Hay algo pendiente');
    expect(withoutHito[1]?.status).toBeUndefined();
    expect(resolveFlowTour(flow, 'PRESIDENT', PRESIDENT)[1]?.status).toBeUndefined();
  });
});
