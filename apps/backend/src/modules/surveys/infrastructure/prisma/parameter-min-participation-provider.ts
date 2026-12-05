import type { SurveyMinParticipationProvider } from '../../domain/ports/survey-min-participation-provider.js';

export interface MinParticipationParameterResolver {
  resolveAt(isoDay: string): Promise<{ readonly MIN_PARTICIPACION: number }>;
}

export class ParameterMinParticipationProvider implements SurveyMinParticipationProvider {
  constructor(private readonly resolver: MinParticipationParameterResolver) {}

  async resolveAt(isoDay: string): Promise<number> {
    const resolved = await this.resolver.resolveAt(isoDay);
    return resolved.MIN_PARTICIPACION;
  }
}
