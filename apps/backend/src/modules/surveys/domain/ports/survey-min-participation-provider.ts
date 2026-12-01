export interface SurveyMinParticipationProvider {
  resolveAt(isoDay: string): Promise<number>;
}
