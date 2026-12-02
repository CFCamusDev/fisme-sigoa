import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../../../shared/errors/app-error.js';
import {
  RESPONDENT_NOT_ELIGIBLE_MESSAGE,
  RespondentNotEligibleError,
} from '../errors/respondent-not-eligible-error.js';
import { assertRespondentInList, normalizeDni } from './respondent-eligibility.js';

describe('respondent eligibility policy (HU-038, T-038-21)', () => {
  it('normalizes valid 8-digit DNIs and allows listed members', () => {
    expect(normalizeDni('12345678')).toBe('12345678');
    expect(normalizeDni(' 12345678 ')).toBe('12345678');

    const member = {
      listMemberId: 'member-1',
      fullName: 'Lucía Paredes',
      position: 'Egresada',
    };
    expect(assertRespondentInList(member)).toEqual(member);
  });

  it('rejects a dni that is not in the session list with the common D6 message', () => {
    expect(() => assertRespondentInList(null)).toThrow(RespondentNotEligibleError);
    expect(() => assertRespondentInList(undefined)).toThrow(RESPONDENT_NOT_ELIGIBLE_MESSAGE);
  });

  it('rejects DNIs with internal spaces, letters, or length other than 8 digits', () => {
    for (const invalid of ['1234 5678', '1234567A', '1234567', '123456789', '']) {
      expect(() => normalizeDni(invalid), `dni "${invalid}"`).toThrow(ValidationError);
    }
  });
});
