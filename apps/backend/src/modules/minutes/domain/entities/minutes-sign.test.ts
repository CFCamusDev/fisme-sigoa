import { describe, expect, it } from 'vitest';
import { MinutesNotEditableError } from '../errors/minutes-not-editable-error.js';
import { MinutesNotDraftError } from '../errors/minutes-not-draft-error.js';
import { MinutesNotInReviewError } from '../errors/minutes-not-in-review-error.js';
import {
  Minutes,
  type MinutesProps,
  type MinutesSignedFile,
  type MinutesStatus,
} from './minutes.js';

const CREATED_AT = new Date('2026-12-10T10:00:00.000Z');
const SIGNED_AT = new Date('2026-12-14T16:45:00.000Z');

const FILE: MinutesSignedFile = {
  provider: 'in-memory',
  publicId: 'minutes-signed/AM-EPIS-01-2026-firmada',
  url: 'https://files.example.test/minutes-signed/AM-EPIS-01-2026-firmada.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 2048,
  sha256: 'a'.repeat(64),
};

function buildMinutes(overrides: Partial<MinutesProps> = {}): Minutes {
  return Minutes.restore({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    year: 2026,
    sequence: 1,
    number: 'AM-EPIS-01/2026',
    status: 'IN_REVIEW',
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
      results: [],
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

describe('Minutes signing', () => {
  it('signs minutes in review keeping the file and signer', () => {
    const inReview = buildMinutes();

    const signed = inReview.sign({ signedBy: 'user-pres', file: FILE }, SIGNED_AT);

    expect(signed.status).toBe('SIGNED');
    expect(signed.updatedAt).toEqual(SIGNED_AT);
    expect(signed.signature).toEqual({ signedAt: SIGNED_AT, signedBy: 'user-pres', file: FILE });
    expect(signed.signature?.file).not.toBe(FILE);
    expect(signed.content).toBe(inReview.content);
  });

  it('keeps the draft untouched when signing produces a new instance', () => {
    const inReview = buildMinutes();

    inReview.sign({ signedBy: 'user-pres', file: FILE }, SIGNED_AT);

    expect(inReview.status).toBe('IN_REVIEW');
    expect(inReview.signature).toBeNull();
  });

  it.each<MinutesStatus>(['DRAFT', 'SIGNED', 'VOIDED'])(
    'rejects signing minutes in %s status',
    (status) => {
      expect(() =>
        buildMinutes({ status }).sign({ signedBy: 'user-pres', file: FILE }, SIGNED_AT),
      ).toThrow(MinutesNotInReviewError);
    },
  );

  it('rejects every change on signed minutes', () => {
    const signed = buildMinutes().sign({ signedBy: 'user-pres', file: FILE }, SIGNED_AT);

    expect(() => signed.withAgenda(['Nuevo punto'], SIGNED_AT)).toThrow(MinutesNotEditableError);
    expect(() => signed.submitForReview({ committeeId: 'comm-1', signers: [] }, SIGNED_AT)).toThrow(
      MinutesNotDraftError,
    );
    expect(() => signed.returnToDraft('Corregir', SIGNED_AT)).toThrow(MinutesNotInReviewError);
    expect(() => signed.sign({ signedBy: 'user-pres', file: FILE }, SIGNED_AT)).toThrow(
      MinutesNotInReviewError,
    );
    expect(signed.status).toBe('SIGNED');
  });

  it('explains which action requires minutes in review', () => {
    expect(() =>
      buildMinutes({ status: 'DRAFT' }).sign({ signedBy: 'user-pres', file: FILE }, SIGNED_AT),
    ).toThrow('Solo se puede firmar un acta En revisión.');
  });
});
