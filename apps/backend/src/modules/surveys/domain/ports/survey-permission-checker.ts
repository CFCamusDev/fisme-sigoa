export interface SurveyPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: 'encuesta.ver' | 'encuesta.editar';
    scope: 'GLOBAL';
  }): Promise<void>;
}
