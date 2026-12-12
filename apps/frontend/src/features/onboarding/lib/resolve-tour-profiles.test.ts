import type { MyPermissionGrant } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { resolveTourProfiles } from './resolve-tour-profiles';

const grant = (code: string, scope: 'GLOBAL' | 'OWN' = 'GLOBAL'): MyPermissionGrant => ({
  code,
  scope,
});

describe('resolveTourProfiles', () => {
  it('resolves each profile from permissions', () => {
    expect(resolveTourProfiles([grant('parametro.editar')]).primary).toBe('ADMINISTRATOR');
    expect(resolveTourProfiles([grant('acta.firmar')]).primary).toBe('PRESIDENT');
    expect(resolveTourProfiles([grant('instrumento.aprobar')]).primary).toBe('PRESIDENT');
    expect(resolveTourProfiles([grant('sesion.editar')]).primary).toBe('MEMBER');
    expect(resolveTourProfiles([grant('instrumento.editar', 'OWN')]).primary).toBe('TEACHER');
    expect(resolveTourProfiles([grant('reporte.ver', 'OWN')]).primary).toBe('READER');
    expect(resolveTourProfiles([]).primary).toBe('READER');
  });

  it('does not treat a global instrument editor as a teacher', () => {
    expect(resolveTourProfiles([grant('instrumento.editar', 'GLOBAL')])).toEqual({
      primary: 'READER',
    });
  });

  it('uses the highest priority profile', () => {
    const all = [
      grant('sesion.editar'),
      grant('acta.firmar'),
      grant('parametro.editar'),
      grant('instrumento.editar', 'OWN'),
    ];
    expect(resolveTourProfiles(all).primary).toBe('ADMINISTRATOR');
    expect(resolveTourProfiles([grant('sesion.editar'), grant('acta.firmar')]).primary).toBe(
      'PRESIDENT',
    );
  });

  it('adds the teacher as secondary profile only when the main one is another', () => {
    expect(
      resolveTourProfiles([grant('sesion.editar'), grant('instrumento.editar', 'OWN')]),
    ).toEqual({ primary: 'MEMBER', secondary: 'TEACHER' });
    expect(resolveTourProfiles([grant('instrumento.editar', 'OWN')])).toEqual({
      primary: 'TEACHER',
    });
  });
});
