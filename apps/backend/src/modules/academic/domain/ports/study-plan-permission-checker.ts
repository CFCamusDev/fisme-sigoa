export interface StudyPlanPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: 'academico.ver' | 'academico.editar';
    scope: 'GLOBAL';
  }): Promise<void>;
}
