export interface SurveyPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: 'encuesta.ver' | 'encuesta.editar' | 'encuesta.publicar' | 'encuesta.cerrar';
    scope: 'GLOBAL';
  }): Promise<void>;
}
