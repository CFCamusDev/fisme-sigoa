export interface RegisterCourseCommand {
  readonly studyPlanId: string;
  readonly cycle: number;
  readonly code: string;
  readonly name: string;
  readonly credits: number;
  readonly actorId: string;
  readonly ip?: string | null;
}
