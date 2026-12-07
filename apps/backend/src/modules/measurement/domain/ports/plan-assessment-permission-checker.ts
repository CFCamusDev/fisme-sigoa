export type PlanAssessmentPermission =
  'plan_assessment.ver' | 'plan_assessment.editar' | 'plan_assessment.aprobar';

export interface PlanAssessmentPermissionChecker {
  assertAllowed(params: {
    actorId: string;
    permission: PlanAssessmentPermission;
    scope: 'GLOBAL';
  }): Promise<void>;
}
