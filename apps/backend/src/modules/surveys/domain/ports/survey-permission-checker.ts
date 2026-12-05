export type SurveyPermission =
  | 'encuesta.ver'
  | 'encuesta.editar'
  | 'encuesta.publicar'
  | 'encuesta.cerrar'
  | 'invitacion.enviar'
  | 'invitacion.reenviar'
  | 'invitacion.revocar';

export interface SurveyPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: SurveyPermission;
    scope: 'GLOBAL';
  }): Promise<void>;
}
