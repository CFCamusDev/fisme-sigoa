import { describe, expect, it } from 'vitest';
import { InvalidMinutesDataError } from '../errors/invalid-minutes-data-error.js';
import { MinutesCommitteeNotInForceError } from '../errors/minutes-committee-not-in-force-error.js';
import { MinutesNotDraftError } from '../errors/minutes-not-draft-error.js';
import { MinutesNotInReviewError } from '../errors/minutes-not-in-review-error.js';
import {
  Minutes,
  type MinutesProps,
  type MinutesReviewSigner,
  type MinutesReviewSnapshot,
  type MinutesStatus,
} from './minutes.js';

const CREATED_AT = new Date('2026-12-10T10:00:00.000Z');
const SUBMITTED_AT = new Date('2026-12-11T15:30:00.000Z');
const RETURNED_AT = new Date('2026-12-12T09:00:00.000Z');

const SIGNERS: readonly MinutesReviewSigner[] = [
  {
    memberId: 'mem-1',
    fullName: 'Dra. Ana María Paredes',
    degree: 'Dra.',
    position: 'PRESIDENT',
    userId: 'user-pres',
  },
  {
    memberId: 'mem-2',
    fullName: 'Ing. Carlos Vega',
    degree: 'Ing.',
    position: 'MEMBER',
    userId: null,
  },
];

function buildMinutes(overrides: Partial<MinutesProps> = {}): Minutes {
  return Minutes.restore({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    year: 2026,
    sequence: 1,
    number: 'AM-EPIS-01/2026',
    status: 'DRAFT',
    templateVersionId: 'tv-1',
    content: {
      schemaVersion: 1,
      general: {
        sessionDate: '2026-12-10',
        startTime: '10:00',
        modality: 'IN_PERSON',
        meetingUrl: null,
        recordingUrl: null,
        convenedBy: 'Presidente del Comité',
      },
      agenda: [{ number: 1, item: 'Revisión de resultados' }],
      attendees: [{ number: 1, name: 'Ana María Paredes', role: 'Presidente' }],
      results: [
        {
          surveyId: 'surv-1',
          surveyTitle: 'Encuesta de Empleadores 2026',
          totalRespondents: 12,
          items: [
            {
              questionId: 'q-1',
              sectionId: 'sec-1',
              sectionTitle: 'Objetivos Educacionales',
              kind: 'OE',
              code: 'OE1',
              statement: 'Nivel de logro OE1',
              answered: 12,
              unanswered: 0,
              hasResponses: true,
              levels: [
                { scaleLevelId: 'lvl-4', value: 4, label: 'Logrado', count: 8, percentage: 66.7 },
              ],
            },
          ],
        },
      ],
    },
    reviewSnapshot: null,
    returnComment: null,
    signature: null,
    correctedMinutesId: null,
    correctionReason: null,
    replacedByMinutesId: null,
    createdBy: 'user-1',
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  });
}

describe('Minutes review state machine', () => {
  it('freezes results and committee signers when submitting a draft', () => {
    const draft = buildMinutes({ returnComment: 'Observación previa' });

    const inReview = draft.submitForReview(
      { committeeId: 'comm-2026', signers: SIGNERS },
      SUBMITTED_AT,
    );

    expect(inReview.status).toBe('IN_REVIEW');
    expect(inReview.returnComment).toBeNull();
    expect(inReview.updatedAt).toEqual(SUBMITTED_AT);
    expect(inReview.reviewSnapshot).toEqual({
      frozenAt: SUBMITTED_AT.toISOString(),
      committeeId: 'comm-2026',
      signers: SIGNERS,
      results: draft.content.results,
      evidences: [],
      omittedEvidenceCount: 0,
    });
    expect(inReview.reviewSnapshot?.results).not.toBe(draft.content.results);
    expect(inReview.reviewSnapshot?.results[0]).not.toBe(draft.content.results[0]);
    expect(inReview.reviewSnapshot?.signers[0]).not.toBe(SIGNERS[0]);
  });

  it('rejects submitting a draft when signers list is empty', () => {
    const draft = buildMinutes();

    expect(() =>
      draft.submitForReview({ committeeId: 'comm-2026', signers: [] }, SUBMITTED_AT),
    ).toThrow(MinutesCommitteeNotInForceError);
  });

  it.each<MinutesStatus>(['IN_REVIEW', 'SIGNED', 'VOIDED'])(
    'rejects submitting minutes in %s status',
    (status) => {
      const minutes = buildMinutes({ status });

      expect(() =>
        minutes.submitForReview({ committeeId: 'comm-2026', signers: SIGNERS }, SUBMITTED_AT),
      ).toThrow(MinutesNotDraftError);
    },
  );

  it('returns minutes in review to draft with trimmed comment and clears snapshot', () => {
    const inReview = buildMinutes().submitForReview(
      { committeeId: 'comm-2026', signers: SIGNERS },
      SUBMITTED_AT,
    );

    const returned = inReview.returnToDraft('  Falta detallar el punto 2  ', RETURNED_AT);

    expect(returned.status).toBe('DRAFT');
    expect(returned.reviewSnapshot).toBeNull();
    expect(returned.returnComment).toBe('Falta detallar el punto 2');
    expect(returned.updatedAt).toEqual(RETURNED_AT);
  });

  it.each<MinutesStatus>(['DRAFT', 'SIGNED', 'VOIDED'])(
    'rejects returning minutes in %s status',
    (status) => {
      const minutes = buildMinutes({ status });

      expect(() => minutes.returnToDraft('Motivo válido', RETURNED_AT)).toThrow(
        MinutesNotInReviewError,
      );
    },
  );

  it('rejects empty, whitespace-only, or over-limit return comments and accepts 1000 chars', () => {
    const inReview = buildMinutes().submitForReview(
      { committeeId: 'comm-2026', signers: SIGNERS },
      SUBMITTED_AT,
    );

    expect(() => inReview.returnToDraft('', RETURNED_AT)).toThrow(InvalidMinutesDataError);
    expect(() => inReview.returnToDraft('   \n\t ', RETURNED_AT)).toThrow(InvalidMinutesDataError);
    expect(() => inReview.returnToDraft('a'.repeat(1001), RETURNED_AT)).toThrow(
      InvalidMinutesDataError,
    );

    const maxComment = 'a'.repeat(1000);
    expect(inReview.returnToDraft(maxComment, RETURNED_AT).returnComment).toHaveLength(1000);
  });

  it('restores minutes with and without reviewSnapshot and returnComment', () => {
    const snapshot: MinutesReviewSnapshot = {
      frozenAt: SUBMITTED_AT.toISOString(),
      committeeId: 'comm-2026',
      signers: SIGNERS,
      results: [],
    };
    const withSnapshot = buildMinutes({
      status: 'IN_REVIEW',
      reviewSnapshot: snapshot,
      returnComment: null,
    });
    const withComment = buildMinutes({
      status: 'DRAFT',
      reviewSnapshot: null,
      returnComment: 'Corregir fecha',
    });

    expect(withSnapshot.reviewSnapshot).toEqual(snapshot);
    expect(withSnapshot.returnComment).toBeNull();
    expect(withComment.reviewSnapshot).toBeNull();
    expect(withComment.returnComment).toBe('Corregir fecha');
  });
});
