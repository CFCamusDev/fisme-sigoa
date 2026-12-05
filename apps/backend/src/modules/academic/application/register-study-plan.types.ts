export interface RegisterStudyPlanCommand {
  readonly curriculumNumber: number;
  readonly version: number;
  readonly makeCurrent: boolean;
  readonly actorId: string;
  readonly ip?: string | null;
}
