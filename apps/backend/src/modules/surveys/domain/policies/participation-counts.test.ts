import { describe, expect, it } from 'vitest';
import { computeParticipationCounts } from './participation-counts.js';

describe('computeParticipationCounts (HU-096, T-096-23)', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  const future = new Date('2026-12-20T12:00:00.000Z');
  const past = new Date('2026-12-01T12:00:00.000Z');

  it('excludes members who already responded from pending and expired counts', () => {
    const counts = computeParticipationCounts({
      invitations: [
        { listMemberId: 'mem-1', status: 'SENT', expiresAt: future },
        { listMemberId: 'mem-2', status: 'PENDING', expiresAt: past },
        { listMemberId: 'mem-3', status: 'SENT', expiresAt: future },
        { listMemberId: 'mem-4', status: 'EXPIRED', expiresAt: past },
        { listMemberId: 'mem-5', status: 'REVOKED', expiresAt: future },
      ],
      respondedMemberIds: new Set(['mem-1', 'mem-2', 'mem-6']),
      now,
    });

    expect(counts).toEqual({
      invited: 4,
      answered: 3,
      pending: 1,
      expired: 1,
    });
  });

  it('returns zeros when there are no invitations or responses', () => {
    expect(
      computeParticipationCounts({
        invitations: [],
        respondedMemberIds: new Set(),
        now,
      }),
    ).toEqual({
      invited: 0,
      answered: 0,
      pending: 0,
      expired: 0,
    });
  });
});
