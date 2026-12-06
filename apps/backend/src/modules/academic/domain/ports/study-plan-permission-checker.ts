export interface StudyPlanPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: 'academico.ver' | 'academico.editar' | 'academico.importar';
    scope: 'GLOBAL' | 'OWN';
  }): Promise<void>;
}
