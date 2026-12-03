export interface MinutesPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: 'acta.ver' | 'acta.editar' | 'acta.enviar_revision';
    scope: 'GLOBAL';
  }): Promise<void>;
}
