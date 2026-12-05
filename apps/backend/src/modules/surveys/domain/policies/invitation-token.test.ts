import { describe, expect, it } from 'vitest';
import { InvalidSurveyDataError } from '../errors/invalid-survey-data-error.js';
import {
  DEFAULT_INVITATION_TOKEN_DAYS,
  INVITATION_TOKEN_BYTES,
  computeInvitationExpiry,
  isInvitationExpired,
} from './invitation-token.js';

describe('invitation token policy (HU-036, T-036-18)', () => {
  it('expires after TOKEN_DIAS days', () => {
    const now = new Date('2026-12-01T10:00:00.000Z');
    const expiresAt = computeInvitationExpiry(now, DEFAULT_INVITATION_TOKEN_DAYS);

    expect(INVITATION_TOKEN_BYTES).toBe(32);
    expect(DEFAULT_INVITATION_TOKEN_DAYS).toBe(7);
    expect(expiresAt.toISOString()).toBe('2026-12-08T10:00:00.000Z');
    expect(isInvitationExpired(expiresAt, new Date('2026-12-08T09:59:59.999Z'))).toBe(false);
    expect(isInvitationExpired(expiresAt, new Date('2026-12-08T10:00:00.000Z'))).toBe(true);
  });

  it('rejects invalid TOKEN_DIAS values', () => {
    const now = new Date('2026-12-01T10:00:00.000Z');

    expect(() => computeInvitationExpiry(now, 0)).toThrow(InvalidSurveyDataError);
    expect(() => computeInvitationExpiry(now, -3)).toThrow(InvalidSurveyDataError);
    expect(() => computeInvitationExpiry(now, 366)).toThrow(InvalidSurveyDataError);
    expect(() => computeInvitationExpiry(now, 7.5)).toThrow(InvalidSurveyDataError);
  });
});
