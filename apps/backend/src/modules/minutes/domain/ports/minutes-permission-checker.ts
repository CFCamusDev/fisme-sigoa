export interface MinutesPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: 'acta.ver' | 'acta.editar' | 'acta.enviar_revision' | 'acta.firmar' | 'acta.anular';
    scope: 'GLOBAL';
  }): Promise<void>;
}
