export interface MinutesPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission:
      | 'acta.ver'
      | 'acta.editar'
      | 'acta.enviar_revision'
      | 'acta.firmar'
      | 'acta.anular'
      | 'documento.descargar';
    scope: 'GLOBAL';
  }): Promise<void>;
}
