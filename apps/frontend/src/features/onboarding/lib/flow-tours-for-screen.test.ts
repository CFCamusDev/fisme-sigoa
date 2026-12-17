import type { MyPermissionGrant } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { getFlowToursForScreen, matchesScreen } from './flow-tours-for-screen';

const INSTRUMENTS = '/cursos-semestre/$offeringId/instrumentos';
const MEASUREMENT = '/cursos-semestre/$offeringId/medicion/$instrumentId';
const TEACHER: readonly MyPermissionGrant[] = [{ code: 'instrumento.editar', scope: 'OWN' }];
const PRESIDENT: readonly MyPermissionGrant[] = [{ code: 'instrumento.aprobar', scope: 'GLOBAL' }];

describe('matchesScreen (HU-095, T-095-28)', () => {
  it('matches route patterns segment by segment', () => {
    expect(matchesScreen(INSTRUMENTS, '/cursos-semestre/off-1/instrumentos')).toBe(true);
    expect(matchesScreen(MEASUREMENT, '/cursos-semestre/off-1/medicion/ins-9')).toBe(true);
    expect(matchesScreen(INSTRUMENTS, INSTRUMENTS)).toBe(true);
    expect(matchesScreen('/mis-cursos', '/mis-cursos')).toBe(true);
  });

  it('does not match partial paths', () => {
    expect(matchesScreen(INSTRUMENTS, '/cursos-semestre/off-1')).toBe(false);
    expect(matchesScreen(INSTRUMENTS, '/cursos-semestre/off-1/instrumentos/extra')).toBe(false);
    expect(matchesScreen(INSTRUMENTS, '/cursos-semestre//instrumentos')).toBe(false);
    expect(matchesScreen('/mis-cursos', '/mis-cursos/x')).toBe(false);
    expect(matchesScreen('/cursos-semestre', '/cursos-semestre/off-1/instrumentos')).toBe(false);
  });
});

describe('getFlowToursForScreen with parameters and screen permissions', () => {
  it('offers the measurement flow on instruments and measurement for the own-instrument permission', () => {
    const instruments = getFlowToursForScreen('/cursos-semestre/off-1/instrumentos', TEACHER);
    const measurement = getFlowToursForScreen('/cursos-semestre/off-1/medicion/ins-9', TEACHER);

    expect(instruments.map((tour) => tour.id)).toEqual(['F1']);
    expect(measurement.map((tour) => tour.id)).toEqual(['F1']);
  });

  it('applies the per-screen permission', () => {
    expect(getFlowToursForScreen('/cursos-semestre/off-1/instrumentos', PRESIDENT)).toEqual([]);
    expect(getFlowToursForScreen('/cursos-semestre/off-1/instrumentos', undefined)).toEqual([]);
    expect(getFlowToursForScreen('/cursos-semestre/off-1/medicion/ins-9', [])).toEqual([]);
    // Las pantallas sin `screenRequires` no cambian.
    expect(getFlowToursForScreen('/cursos-semestre', PRESIDENT).map((tour) => tour.id)).toEqual([
      'F1',
    ]);
  });
});
