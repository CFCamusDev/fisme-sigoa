import { describe, expect, it } from 'vitest';
import { InvitationInvalidTransitionError } from '../errors/invitation-invalid-transition-error.js';
import {
  INVITATION_STATUSES,
  assertInvitationTransition,
  canTransition,
  effectiveStatus,
  isResendable,
  type InvitationStatus,
} from './invitation-status.js';

describe('invitation status policy (HU-036, T-036-19)', () => {
  it('allows the documented transitions only', () => {
    const allowed: Array<[InvitationStatus, InvitationStatus]> = [
      ['PENDING', 'SENT'],
      ['PENDING', 'REVOKED'],
      ['PENDING', 'EXPIRED'],
      ['SENT', 'ANSWERED'],
      ['SENT', 'REVOKED'],
      ['SENT', 'EXPIRED'],
      ['EXPIRED', 'PENDING'],
    ];

    for (const from of INVITATION_STATUSES) {
      for (const to of INVITATION_STATUSES) {
        const expected = allowed.some(([f, t]) => f === from && t === to);
        expect(canTransition(from, to), `${from} -> ${to}`).toBe(expected);
        if (expected) {
          expect(() => assertInvitationTransition(from, to)).not.toThrow();
        } else {
          expect(() => assertInvitationTransition(from, to)).toThrow(
            InvitationInvalidTransitionError,
          );
        }
      }
    }
  });

  it('derives EXPIRED from expiresAt', () => {
    const now = new Date('2026-12-01T12:00:00.000Z');
    const past = new Date('2026-11-30T12:00:00.000Z');
    const equal = new Date('2026-12-01T12:00:00.000Z');
    const future = new Date('2026-12-08T12:00:00.000Z');

    expect(effectiveStatus('PENDING', past, now)).toBe('EXPIRED');
    expect(effectiveStatus('SENT', past, now)).toBe('EXPIRED');
    expect(effectiveStatus('PENDING', equal, now)).toBe('EXPIRED');
    expect(effectiveStatus('PENDING', future, now)).toBe('PENDING');
    expect(effectiveStatus('SENT', future, now)).toBe('SENT');
    expect(effectiveStatus('ANSWERED', past, now)).toBe('ANSWERED');
    expect(effectiveStatus('REVOKED', past, now)).toBe('REVOKED');
  });

  it('ANSWERED and REVOKED are final', () => {
    for (const target of INVITATION_STATUSES) {
      expect(canTransition('ANSWERED', target)).toBe(false);
      expect(canTransition('REVOKED', target)).toBe(false);
    }

    expect(isResendable('PENDING')).toBe(true);
    expect(isResendable('SENT')).toBe(true);
    expect(isResendable('EXPIRED')).toBe(true);
    expect(isResendable('ANSWERED')).toBe(false);
    expect(isResendable('REVOKED')).toBe(false);
  });
});
