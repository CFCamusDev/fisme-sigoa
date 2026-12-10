import { describe, expect, it } from 'vitest';
import { buildTourSteps, TOUR_SELECTORS } from './tour-steps';

const groups = [
  { id: 'inicio', title: 'Inicio', itemTitles: ['Dashboard'] },
  { id: 'procesos', title: 'Procesos', itemTitles: ['Ejecuciones', 'Cronograma'] },
  { id: 'admin', title: 'Administración', itemTitles: [] },
];

describe('buildTourSteps', () => {
  it('builds one step per visible group and none for hidden ones', () => {
    const ids = buildTourSteps(groups).map((step) => step.id);

    expect(ids).toContain('group-inicio');
    expect(ids).toContain('group-procesos');
    expect(ids).not.toContain('group-admin');
  });

  it('lists the visible item titles in each group step', () => {
    const step = buildTourSteps(groups).find((entry) => entry.id === 'group-procesos');

    expect(step?.description).toBe('Incluye: Ejecuciones, Cronograma.');
    expect(step?.selector).toBe(TOUR_SELECTORS.sidebar);
  });

  it('adds welcome, help and user-menu steps around the groups', () => {
    const ids = buildTourSteps(groups).map((step) => step.id);

    expect(ids[0]).toBe('welcome');
    expect(ids.slice(-2)).toEqual(['help-menu', 'user-menu']);
  });

  it('returns only common steps when no group is visible', () => {
    const ids = buildTourSteps([{ id: 'admin', title: 'Administración', itemTitles: [] }]).map(
      (step) => step.id,
    );

    expect(ids).toEqual(['welcome', 'help-menu', 'user-menu']);
  });
});
