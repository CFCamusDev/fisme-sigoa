export interface MinutesPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: 'acta.ver' | 'acta.editar';
    scope: 'GLOBAL';
  }): Promise<void>;
}
