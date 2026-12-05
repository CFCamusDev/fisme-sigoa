import { describe, expect, it } from 'vitest';
import { getMinutesSubmitBlockers, hasCommitteeInForce } from './submit-blockers.js';

const COMMITTEE = {
  committeeId: 'c-1',
  members: [
    {
      memberId: 'm-1',
      fullName: 'Ana Prueba',
      degree: 'Mg.',
      position: 'PRESIDENT' as const,
      userId: null,
    },
  ],
};

describe('getMinutesSubmitBlockers', () => {
  it('reports COMMITTEE_MISSING for a draft without a committee', () => {
    expect(getMinutesSubmitBlockers({ status: 'DRAFT', committee: null })).toEqual([
      'COMMITTEE_MISSING',
    ]);
  });

  it('reports COMMITTEE_MISSING for a committee without members', () => {
    expect(
      getMinutesSubmitBlockers({
        status: 'DRAFT',
        committee: { committeeId: 'c-1', members: [] },
      }),
    ).toEqual(['COMMITTEE_MISSING']);
  });

  it('returns no blockers when a committee is in force', () => {
    expect(getMinutesSubmitBlockers({ status: 'DRAFT', committee: COMMITTEE })).toEqual([]);
  });

  it.each(['IN_REVIEW', 'SIGNED', 'VOIDED'])('returns no blockers for a %s minutes', (status) => {
    expect(getMinutesSubmitBlockers({ status, committee: null })).toEqual([]);
  });

  it('tells whether a committee is usable', () => {
    expect(hasCommitteeInForce(null)).toBe(false);
    expect(hasCommitteeInForce(COMMITTEE)).toBe(true);
  });
});
