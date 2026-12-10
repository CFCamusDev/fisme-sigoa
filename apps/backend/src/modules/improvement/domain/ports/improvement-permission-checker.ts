export type ImprovementPermission =
  | 'accion_mejora.ver'
  | 'accion_mejora.editar'
  | 'accion_mejora.avanzar'
  | 'plan_mejora.ver'
  | 'plan_mejora.editar'
  | 'documento.descargar';

/** Recurso cuyo alcance Propio se resuelve por su responsable (HU-066, D2). */
export const IMPROVEMENT_ACTION_RESOURCE_TYPE = 'IMPROVEMENT_ACTION';

export interface ImprovementPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: ImprovementPermission;
    scope: 'GLOBAL' | 'OWN';
    meta?: { method?: string; route?: string };
  }): Promise<void>;

  /**
   * Con alcance Global pasa siempre; con alcance Propio exige que el actor sea el responsable de la
   * acción. Un permiso ausente o una acción de otro responsable lanzan `ForbiddenError`.
   */
  assertAllowedOnResource(params: {
    actorId: string;
    permission: ImprovementPermission;
    resource: { type: string; id: string };
    meta?: { method?: string; route?: string };
  }): Promise<void>;
}
