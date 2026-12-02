import type { SurveyStatus } from '../entities/survey.js';
import { SurveyInvalidTransitionError } from '../errors/survey-invalid-transition-error.js';
import { SurveyLowParticipationError } from '../errors/survey-low-participation-error.js';
import { SurveyNotEditableError } from '../errors/survey-not-editable-error.js';

const ALLOWED_TRANSITIONS: Record<SurveyStatus, readonly SurveyStatus[]> = {
  DRAFT: ['PUBLISHED'],
  PUBLISHED: ['CLOSED'],
  CLOSED: [],
};

export function assertSurveyTransition(from: SurveyStatus, to: SurveyStatus): void {
  if (!ALLOWED_TRANSITIONS[from].includes(to)) {
    throw new SurveyInvalidTransitionError(from, to);
  }
}

export function assertSurveyEditable(status: SurveyStatus): void {
  if (status !== 'DRAFT') {
    throw new SurveyNotEditableError(status);
  }
}

export interface CloseConfirmationInput {
  readonly answered: number;
  readonly minParticipation: number;
  readonly reason?: string | null;
}

export function assertCloseConfirmed(input: CloseConfirmationInput): void {
  if (input.answered >= input.minParticipation) {
    return;
  }

  const trimmedReason = input.reason?.trim() ?? '';
  if (trimmedReason.length === 0) {
    throw new SurveyLowParticipationError(input.answered, input.minParticipation);
  }
}
