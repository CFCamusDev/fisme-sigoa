export interface ParticipationProgress {
  readonly remainingToMinimum: number;
  readonly minimumReached: boolean;
}

/**
 * Compares the real answers against the minimum participation snapshot of the survey (RN-054).
 */
export function buildParticipationProgress(params: {
  readonly answered: number;
  readonly minRequired: number;
}): ParticipationProgress {
  return {
    remainingToMinimum: Math.max(0, params.minRequired - params.answered),
    minimumReached: params.answered >= params.minRequired,
  };
}
