import { describe, expect, it } from 'vitest';
import { InvalidMinutesDataError } from '../errors/invalid-minutes-data-error.js';
import { MinutesNotDraftError } from '../errors/minutes-not-draft-error.js';
import { MinutesNotEditableError } from '../errors/minutes-not-editable-error.js';
import { MinutesNotInReviewError } from '../errors/minutes-not-in-review-error.js';
import { MinutesNotSignedError } from '../errors/minutes-not-signed-error.js';
import { MinutesNumber } from '../value-objects/minutes-number.js';
import { Minutes, type MinutesProps, type MinutesStatus } from './minutes.js';

const CREATED_AT = new Date('2026-12-10T10:00:00.000Z');
const NOW = new Date('2026-12-20T09:00:00.000Z');
const NUMBER = MinutesNumber.of({ programCode: 'EPIS', year: 2026, sequence: 2 });

function buildMinutes(overrides: Partial<MinutesProps> = {}): Minutes {
  return Minutes.restore({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    year: 2026,
    sequence: 1,
    number: 'AM-EPIS-01/2026',
    status: 'SIGNED',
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
    reviewSnapshot: {
      frozenAt: '2026-12-11T10:00:00.000Z',
      committeeId: 'comm-1',
      signers: [],
      results: [],
    },
    returnComment: null,
    signature: {
      signedAt: new Date('2026-12-12T10:00:00.000Z'),
      signedBy: 'user-pres',
      file: {
        provider: 'in-memory',
        publicId: 'minutes-signed/a',
        url: 'https://files.example.test/a.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
        sha256: 'a'.repeat(64),
      },
    },
    correctedMinutesId: null,
    correctionReason: null,
    replacedByMinutesId: null,
    createdBy: 'user-1',
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  });
}

function correct(original: Minutes, reason = 'Error en la fecha de la sesión'): Minutes {
  return Minutes.createCorrection(
    original,
    { id: 'min-2', number: NUMBER, reason, createdBy: 'user-pres' },
    NOW,
  );
}

describe('Minutes correction', () => {
  it('creates a draft correction that references the signed minutes', () => {
    const original = buildMinutes();

    const correction = correct(original, '  Error en la fecha de la sesión  ');

    expect(correction.status).toBe('DRAFT');
    expect(correction.correctedMinutesId).toBe('min-1');
    expect(correction.correctionReason).toBe('Error en la fecha de la sesión');
    expect(correction.number).toBe('AM-EPIS-02/2026');
    expect(correction.sessionId).toBe(original.sessionId);
    expect(correction.programId).toBe(original.programId);
    expect(correction.templateVersionId).toBe(original.templateVersionId);
    expect(correction.signature).toBeNull();
    expect(correction.reviewSnapshot).toBeNull();
    expect(correction.createdBy).toBe('user-pres');
    expect(correction.createdAt).toEqual(NOW);
  });

  it('copies the content deeply so the correction can change without touching the original', () => {
    const original = buildMinutes();

    const correction = correct(original);
    const edited = correction.withAgenda(['Punto corregido'], NOW);

    expect(correction.content).toEqual(original.content);
    expect(correction.content).not.toBe(original.content);
    expect(edited.content.agenda).toEqual([{ number: 1, item: 'Punto corregido' }]);
    expect(original.content.agenda).toEqual([{ number: 1, item: 'Revisión de resultados' }]);
  });

  it('leaves the signed original untouched when creating the correction', () => {
    const original = buildMinutes();

    correct(original);

    expect(original.status).toBe('SIGNED');
    expect(original.signature).not.toBeNull();
    expect(original.updatedAt).toEqual(CREATED_AT);
  });

  it.each<MinutesStatus>(['DRAFT', 'IN_REVIEW', 'VOIDED'])(
    'rejects correcting minutes in %s status',
    (status) => {
      expect(() => correct(buildMinutes({ status }))).toThrow(MinutesNotSignedError);
    },
  );

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['too long', 'x'.repeat(1001)],
  ])('rejects a %s reason', (_label, reason) => {
    expect(() => correct(buildMinutes(), reason)).toThrow(InvalidMinutesDataError);
  });

  it('accepts a reason of exactly 1000 characters', () => {
    expect(correct(buildMinutes(), 'x'.repeat(1000)).correctionReason).toHaveLength(1000);
  });

  it('voids the original keeping its content untouched', () => {
    const original = buildMinutes();

    const voided = original.voidByCorrection(NOW);

    expect(voided.status).toBe('VOIDED');
    expect(voided.updatedAt).toEqual(NOW);
    expect(voided.content).toBe(original.content);
    expect(voided.signature).toBe(original.signature);
    expect(voided.reviewSnapshot).toBe(original.reviewSnapshot);
    expect(voided.number).toBe(original.number);
    expect(original.status).toBe('SIGNED');
  });

  it.each<MinutesStatus>(['DRAFT', 'IN_REVIEW', 'VOIDED'])(
    'rejects voiding minutes in %s status',
    (status) => {
      expect(() => buildMinutes({ status }).voidByCorrection(NOW)).toThrow(MinutesNotSignedError);
    },
  );

  it('rejects every change on voided minutes', () => {
    const voided = buildMinutes().voidByCorrection(NOW);

    expect(() => voided.withAgenda(['Otro'], NOW)).toThrow(MinutesNotEditableError);
    expect(() => voided.submitForReview({ committeeId: 'comm-1', signers: [] }, NOW)).toThrow(
      MinutesNotDraftError,
    );
    expect(() => voided.returnToDraft('Corregir', NOW)).toThrow(MinutesNotInReviewError);
    expect(() =>
      voided.sign(
        {
          signedBy: 'user-pres',
          file: voided.signature!.file,
        },
        NOW,
      ),
    ).toThrow(MinutesNotInReviewError);
    expect(voided.status).toBe('VOIDED');
  });
});
