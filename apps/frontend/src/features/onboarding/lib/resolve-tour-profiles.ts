import type { MyPermissionGrant } from '@sigoa/shared';
import { isPermissionGranted } from '@/hooks/use-permission';
import type { TourProfile } from '../content/types';

export interface ResolvedTourProfiles {
  /** Perfil principal (prioridad Administrador > Presidente > Miembro > Docente > Lector). */
  readonly primary: TourProfile;
  /** Perfil de Docente adicional cuando el usuario también lo es (D3). */
  readonly secondary?: 'TEACHER';
}

function hasPermission(grants: readonly MyPermissionGrant[], code: string): boolean {
  return grants.some((grant) => grant.code === code);
}

/** Docente = `instrumento.editar` con alcance propio exacto: un `GLOBAL` no lo hace docente (D1). */
function isTeacher(grants: readonly MyPermissionGrant[]): boolean {
  return grants.some((grant) => grant.code === 'instrumento.editar' && grant.scope === 'OWN');
}

/**
 * Deduce el perfil del tour a partir de los permisos, nunca del nombre del rol (RS-002, D1).
 * Función pura: sin DOM ni red.
 */
export function resolveTourProfiles(grants: readonly MyPermissionGrant[]): ResolvedTourProfiles {
  const teacher = isTeacher(grants);
  const isPresident =
    isPermissionGranted(grants, 'acta.firmar', 'GLOBAL') ||
    isPermissionGranted(grants, 'instrumento.aprobar', 'GLOBAL');

  let primary: TourProfile;
  if (isPermissionGranted(grants, 'parametro.editar', 'GLOBAL')) {
    primary = 'ADMINISTRATOR';
  } else if (isPresident) {
    primary = 'PRESIDENT';
  } else if (hasPermission(grants, 'sesion.editar')) {
    primary = 'MEMBER';
  } else if (teacher) {
    primary = 'TEACHER';
  } else {
    primary = 'READER';
  }

  return primary !== 'TEACHER' && teacher ? { primary, secondary: 'TEACHER' } : { primary };
}
