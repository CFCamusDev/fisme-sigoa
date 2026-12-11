import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FLOW_TOURS } from '../content/flow-tours';
import { PAGE_ANCHORS } from '../content/page-anchors';
import { TOUR_PREVIEWS } from '../content/tour-previews';
import { MAX_FLOW_STEPS } from './flow-tour.schema';

const SRC = resolve(import.meta.dirname, '../../..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx') ? [path] : [];
  });
}

const sources = sourceFiles(join(SRC, 'features')).map((path) => ({
  path,
  text: readFileSync(path, 'utf8'),
}));

describe('page anchors (HU-095, D13)', () => {
  // Las anclas de vista previa las dibuja `TourPreviewSlot`, no una pantalla (T-095-33).
  const SCREEN_ANCHORS = Object.keys(PAGE_ANCHORS).filter((id) => !id.startsWith('preview-'));

  it.each(Object.entries(TOUR_PREVIEWS))(
    'preview %s has its slot on a screen and its anchor is registered',
    (id, preview) => {
      const users = sources.filter((source) => source.text.includes(`<TourPreviewSlot id="${id}"`));

      expect(users, id).toHaveLength(1);
      expect(PAGE_ANCHORS[preview.anchor].screen).toBe(preview.screen);
    },
  );

  it.each(SCREEN_ANCHORS)('anchor %s is rendered by a screen component', (id) => {
    const users = sources.filter((source) => source.text.includes(`tourAnchor('${id}')`));

    expect(users.length, `ninguna pantalla dibuja el ancla ${id}`).toBeGreaterThan(0);
  });

  it('every anchor used by a flow step is registered and used by a screen', () => {
    for (const tour of FLOW_TOURS) {
      for (const step of tour.steps) {
        if (!step.anchor) continue;
        expect(PAGE_ANCHORS[step.anchor], `${tour.id}/${step.id}`).toBeDefined();
        expect(PAGE_ANCHORS[step.anchor].screen, `${tour.id}/${step.id}`).toBe(step.screen);
      }
    }
  });

  it('no screen draws an anchor that is not registered', () => {
    for (const source of sources) {
      for (const match of source.text.matchAll(/tourAnchor\('([^']+)'\)/g)) {
        expect(Object.keys(PAGE_ANCHORS), `${source.path} -> ${match[1]}`).toContain(match[1]);
      }
    }
  });

  it('each row anchor is drawn only conditionally on the first row (T-095-30)', () => {
    const ROW_ANCHORS = [
      'my-courses-instruments-button',
      'instrument-measure-link',
      'sessions-survey-button',
      'sessions-minutes-button',
      'executions-open-button',
    ];
    for (const id of ROW_ANCHORS) {
      const users = sources.filter((source) => source.text.includes(`tourAnchor('${id}')`));
      expect(users, id).toHaveLength(1);
      const line = users[0]!.text.split('\n').find((l) => l.includes(`tourAnchor('${id}')`))!;
      expect(line, `${id} sin condición de primera fila`).toMatch(/\? tourAnchor/);
    }
  });
});

describe('flow content with row, button and column anchors (HU-095, T-095-30)', () => {
  const steps = FLOW_TOURS.flatMap((tour) => tour.steps.map((step) => ({ tour, step })));

  it('F1 has the open-measurement step on the instruments screen', () => {
    const f1 = FLOW_TOURS.find((tour) => tour.id === 'F1')!;
    const ids = f1.steps.map((step) => step.id);
    const open = f1.steps.find((step) => step.id === 'open-measurement')!;

    expect(ids.indexOf('open-measurement')).toBeLessThan(ids.indexOf('register-measurement'));
    expect(open.screen).toBe('/cursos-semestre/$offeringId/instrumentos');
    expect(open.anchor).toBe('instrument-measure-link');
    expect(open.roles).toEqual(['TEACHER']);
    expect(f1.steps).toHaveLength(MAX_FLOW_STEPS);
  });

  it('F1 F3 F4 and F5 declare the previews of the task', () => {
    const previews = steps
      .filter((item) => item.step.preview)
      .map((item) => `${item.tour.id}/${item.step.id}:${item.step.preview!.id}`);

    expect(previews).toEqual([
      'F1/open-measurement:row-actions-instruments',
      'F3/send-invitations:row-actions-sessions',
      'F3/draft-minutes:row-actions-sessions',
      'F3/sign-minutes:row-actions-sessions',
      'F4/direct:columns-results',
      'F4/indirect:columns-results',
      'F4/combined:columns-results',
      'F4/goal:columns-results',
      'F5/consolidate:row-actions-executions',
      'F5/close:row-actions-executions',
    ]);
    for (const { step } of steps.filter((item) => item.step.preview)) {
      expect(step.emptyText, step.id).toBeTruthy();
      expect(step.emptyText, step.id).not.toBe(step.text);
    }
  });

  it('F5 ends on a screen step with its anchor', () => {
    const f5 = FLOW_TOURS.find((tour) => tour.id === 'F5')!;
    const last = f5.steps.at(-1)!;

    expect(last.screen).toBe('/ejecuciones');
    expect(last.anchor).toBe('executions-open-button');
  });

  it.each([
    ['F1', 'my-courses', 'Instrumentos'],
    ['F3', 'send-invitations', 'Encuestas'],
    ['F3', 'draft-minutes', 'Acta'],
    ['F3', 'sign-minutes', 'Acta'],
    ['F4', 'direct', 'Logro directo'],
    ['F4', 'indirect', 'Logro indirecto'],
    ['F4', 'combined', 'Logro combinado'],
    ['F4', 'goal', 'Meta'],
    ['F5', 'close', 'Ver tablero'],
  ])('%s/%s text names the screen and the button or column «%s»', (tourId, stepId, label) => {
    const found = steps.find((item) => item.tour.id === tourId && item.step.id === stepId)!;

    expect(found.step.text).toContain(`«${label}»`);
    expect(found.step.text).toMatch(/En (Sesiones|Resultados por AG|Ejecuciones|«Mis cursos»)/);
  });
});
