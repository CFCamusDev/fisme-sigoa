import { InvalidSurveyDataError } from '../errors/invalid-survey-data-error.js';

export const INVITATION_TOKEN_BYTES = 32;
export const DEFAULT_INVITATION_TOKEN_DAYS = 7;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Computes the server-side expiration timestamp from TOKEN_DIAS.
 */
export function computeInvitationExpiry(now: Date, days: number): Date {
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    throw new InvalidSurveyDataError(
      'La vigencia del token de invitación (TOKEN_DIAS) debe ser un entero entre 1 y 365 días.',
    );
  }
  return new Date(now.getTime() + days * MS_PER_DAY);
}

/**
 * Returns true if the invitation expiration timestamp has elapsed.
 */
export function isInvitationExpired(expiresAt: Date, now: Date = new Date()): boolean {
  return expiresAt.getTime() <= now.getTime();
}
