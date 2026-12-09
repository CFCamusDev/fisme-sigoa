export type ResultsPermission = 'resultado.ver' | 'resultado.recalcular';

export interface ResultsPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: ResultsPermission;
    scope: 'GLOBAL' | 'OWN';
    meta?: { method?: string; route?: string };
  }): Promise<void>;
}
