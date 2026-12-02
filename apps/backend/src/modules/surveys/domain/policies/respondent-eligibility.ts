import { STAKEHOLDER_DNI_PATTERN } from '@sigoa/shared';
import { ValidationError } from '../../../../shared/errors/app-error.js';
import { RespondentNotEligibleError } from '../errors/respondent-not-eligible-error.js';

export interface EligibleRespondentRef {
  readonly listMemberId: string;
  readonly fullName: string;
  readonly position: string | null;
}

/**
 * Normalizes a DNI string (trimming outer whitespace) and verifies it has exactly 8 digits.
 */
export function normalizeDni(rawDni: string): string {
  const normalized = rawDni.trim();
  if (!STAKEHOLDER_DNI_PATTERN.test(normalized)) {
    throw new ValidationError('El DNI debe tener exactamente 8 dígitos', [
      { field: 'respondent.dni', message: 'El DNI debe tener exactamente 8 dígitos' },
    ]);
  }
  return normalized;
}

/**
 * Ensures the respondent belongs to the session's Annex 3 stakeholder list (CA2).
 * Throws RespondentNotEligibleError (403) when absent.
 */
export function assertRespondentInList<T extends EligibleRespondentRef>(
  member: T | null | undefined,
): T {
  if (!member) {
    throw new RespondentNotEligibleError();
  }
  return member;
}
