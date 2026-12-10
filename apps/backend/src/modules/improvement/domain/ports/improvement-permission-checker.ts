export type ImprovementPermission =
  'accion_mejora.ver' | 'accion_mejora.editar' | 'plan_mejora.ver' | 'plan_mejora.editar';

export interface ImprovementPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: ImprovementPermission;
    scope: 'GLOBAL' | 'OWN';
    meta?: { method?: string; route?: string };
  }): Promise<void>;
}
