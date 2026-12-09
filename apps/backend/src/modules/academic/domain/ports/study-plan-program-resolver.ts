export interface StudyPlanProgramResolver {
  getCurrentProgramId(): Promise<string | null>;
}
