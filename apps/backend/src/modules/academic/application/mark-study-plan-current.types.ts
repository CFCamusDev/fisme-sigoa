export interface MarkStudyPlanCurrentCommand {
  readonly studyPlanId: string;
  readonly actorId: string;
  readonly ip?: string | null;
}
