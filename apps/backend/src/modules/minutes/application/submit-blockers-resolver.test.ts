import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { Minutes } from '../domain/entities/minutes.js';
import type { MinutesCommitteeReader } from '../domain/ports/index.js';
import { MinutesNumber } from '../domain/value-objects/minutes-number.js';
import { CommitteeMinutesSubmitBlockersResolver } from './submit-blockers-resolver.js';

const NOW = new Date('2026-12-11T10:00:00.000Z');

function buildDraft(): Minutes {
  return Minutes.createDraft({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    number: MinutesNumber.of({ programCode: 'EPIS', year: 2026, sequence: 1 }),
    templateVersionId: 'tv-2',
    content: {
      schemaVersion: 1,
      general: {
        sessionDate: '2026-12-10',
        startTime: '10:00',
        modality: 'IN_PERSON',
        meetingUrl: null,
        recordingUrl: null,
        convenedBy: 'Persona Convocante',
      },
      agenda: [],
      attendees: [],
      results: [],
    },
    createdBy: 'user-1',
    createdAt: NOW,
  });
}

describe('CommitteeMinutesSubmitBlockersResolver', () => {
  it('treats a committee without members as missing', async () => {
    const reader = mock<MinutesCommitteeReader>();
    reader.findInForceForSession.mockResolvedValue({ committeeId: 'c-1', members: [] });

    const blockers = await new CommitteeMinutesSubmitBlockersResolver(reader).resolve(buildDraft());

    expect(blockers).toEqual(['COMMITTEE_MISSING']);
  });

  it('does not read the committee for a signed minutes', async () => {
    const reader = mock<MinutesCommitteeReader>();
    const draft = buildDraft();
    const inReview = Minutes.restore({
      id: draft.id,
      sessionId: draft.sessionId,
      programId: draft.programId,
      year: draft.year,
      sequence: draft.sequence,
      number: draft.number,
      status: 'SIGNED',
      templateVersionId: draft.templateVersionId,
      content: draft.content,
      reviewSnapshot: null,
      returnComment: null,
      signature: null,
      correctedMinutesId: null,
      correctionReason: null,
      replacedByMinutesId: null,
      createdBy: draft.createdBy,
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt,
    });

    const blockers = await new CommitteeMinutesSubmitBlockersResolver(reader).resolve(inReview);

    expect(blockers).toEqual([]);
    expect(reader.findInForceForSession).not.toHaveBeenCalled();
  });
});
