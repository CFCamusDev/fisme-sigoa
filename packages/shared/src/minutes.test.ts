import { describe, expect, it } from 'vitest';
import {
  correctMinutesBodySchema,
  correctMinutesQuerySchema,
  downloadMinutesPdfParamsSchema,
  downloadMinutesPdfQuerySchema,
  editMinutesBodySchema,
  editMinutesQuerySchema,
  generateMinutesBodySchema,
  MAX_MINUTES_CORRECTION_REASON_LENGTH,
  MINUTES_SIGNED_PDF_MAX_BYTES,
  MINUTES_SIGNED_PDF_MIME_TYPE,
  minutesDtoSchema,
  minutesIdParamSchema,
  minutesQuerySchema,
  minutesSignatureSchema,
  minutesStatusSchema,
  returnMinutesToDraftBodySchema,
  signMinutesQuerySchema,
  submitMinutesForReviewBodySchema,
} from './minutes.js';

function buildDto(overrides: Record<string, unknown> = {}) {
  return {
    id: 'min-1',
    sessionId: 'sess-1',
    number: 'AM-EPIS-01/2026',
    year: 2026,
    sequence: 1,
    status: 'DRAFT',
    templateVersion: {
      id: 'tv-1',
      number: 2,
      templateCode: 'ACTA',
      templateName: 'Acta de sesión',
    },
    correctedMinutesId: null,
    correctionReason: null,
    replacedByMinutesId: null,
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
      agenda: [{ number: 1, item: 'Proceso: Revisión' }],
      attendees: [{ number: 1, name: 'Ana Prueba', role: null }],
      results: [],
    },
    reviewSnapshot: null,
    returnComment: null,
    signature: null,
    contributions: [],
    contributionTargets: [{ kind: 'OE', code: 'OEP1', title: 'Formar profesionales' }],
    submitBlockers: [],
    createdById: 'user-1',
    createdAt: '2026-12-11T10:00:00.000Z',
    updatedAt: '2026-12-11T10:30:00.000Z',
    ...overrides,
  };
}

describe('minutes contracts', () => {
  it('accepts a complete minutes dto', () => {
    const dto = buildDto({
      contributions: [
        {
          id: 'c-1',
          kind: 'OPEN_QUESTION',
          code: null,
          heading: '¿Qué mejorarías?',
          text: '1. Más',
          order: 1,
        },
      ],
    });

    expect(minutesDtoSchema.safeParse(dto).success).toBe(true);
  });

  it('accepts an incomplete but valid dto: no links, no role and no contributions', () => {
    const parsed = minutesDtoSchema.safeParse(buildDto());

    expect(parsed.success).toBe(true);
    expect(parsed.data?.contributions).toEqual([]);
    expect(parsed.data?.content.general.meetingUrl).toBeNull();
    expect(parsed.data?.content.attendees[0]?.role).toBeNull();
  });

  it('rejects unknown fields', () => {
    expect(minutesDtoSchema.safeParse(buildDto({ extra: true })).success).toBe(false);
    expect(
      minutesDtoSchema.safeParse(
        buildDto({
          templateVersion: { id: 'tv', number: 1, templateCode: 'A', templateName: 'B', x: 1 },
        }),
      ).success,
    ).toBe(false);
  });

  it('rejects an invalid status and a status in lower case', () => {
    expect(minutesDtoSchema.safeParse(buildDto({ status: 'OPEN' })).success).toBe(false);
    expect(minutesStatusSchema.safeParse('draft').success).toBe(false);
    expect(minutesStatusSchema.safeParse('VOIDED').success).toBe(true);
  });

  it('rejects an identifier longer than 64 characters', () => {
    expect(minutesDtoSchema.safeParse(buildDto({ id: 'a'.repeat(65) })).success).toBe(false);
    expect(minutesDtoSchema.safeParse(buildDto({ id: 'a'.repeat(64) })).success).toBe(true);
  });

  it('rejects a sequence below 1 and a non-iso creation date', () => {
    expect(minutesDtoSchema.safeParse(buildDto({ sequence: 0 })).success).toBe(false);
    expect(minutesDtoSchema.safeParse(buildDto({ createdAt: '10/12/2026' })).success).toBe(false);
  });

  it('only accepts an empty body and an empty query', () => {
    expect(generateMinutesBodySchema.safeParse({}).success).toBe(true);
    expect(generateMinutesBodySchema.safeParse({ x: 1 }).success).toBe(false);
    expect(minutesQuerySchema.safeParse({}).success).toBe(true);
    expect(minutesQuerySchema.safeParse({ page: '1' }).success).toBe(false);
  });
});

describe('minutes dto concurrency token and targets (HU-043)', () => {
  it('requires updatedAt and contributionTargets and rejects malformed ones', () => {
    const { updatedAt: _u, ...withoutUpdatedAt } = buildDto();
    const { contributionTargets: _t, ...withoutTargets } = buildDto();
    expect(minutesDtoSchema.safeParse(withoutUpdatedAt).success).toBe(false);
    expect(minutesDtoSchema.safeParse(withoutTargets).success).toBe(false);
    expect(minutesDtoSchema.safeParse(buildDto({ updatedAt: '11/12/2026' })).success).toBe(false);
    expect(
      minutesDtoSchema.safeParse(
        buildDto({ contributionTargets: [{ kind: 'OPEN_QUESTION', code: 'x', title: 'y' }] }),
      ).success,
    ).toBe(false);
    expect(minutesDtoSchema.safeParse(buildDto({ contributionTargets: [] })).success).toBe(true);
  });
});

describe('minutes dto submit blockers (HU-092)', () => {
  it('requires submitBlockers and accepts only known reasons', () => {
    const { submitBlockers: _b, ...withoutBlockers } = buildDto();
    expect(minutesDtoSchema.safeParse(withoutBlockers).success).toBe(false);
    expect(
      minutesDtoSchema.safeParse(buildDto({ submitBlockers: ['COMMITTEE_MISSING'] })).success,
    ).toBe(true);
    expect(minutesDtoSchema.safeParse(buildDto({ submitBlockers: ['OTHER'] })).success).toBe(false);
    expect(minutesDtoSchema.safeParse(buildDto({ submitBlockers: null })).success).toBe(false);
  });
});

describe('editMinutesBodySchema (HU-043)', () => {
  const valid = {
    expectedUpdatedAt: '2026-12-11T10:00:00.000Z',
    agenda: ['Punto 1'],
    contributions: [
      { id: 'c-1', text: 'Texto' },
      { kind: 'OE', code: 'OEP1', text: '' },
    ],
  };

  it('accepts a valid edit and the incomplete-but-valid one', () => {
    expect(editMinutesBodySchema.safeParse(valid).success).toBe(true);
    expect(
      editMinutesBodySchema.safeParse({
        expectedUpdatedAt: valid.expectedUpdatedAt,
        agenda: [],
        contributions: [],
      }).success,
    ).toBe(true);
  });

  it('rejects results, attendees and any unknown field in the body (CA2)', () => {
    expect(editMinutesBodySchema.safeParse({ ...valid, results: [] }).success).toBe(false);
    expect(editMinutesBodySchema.safeParse({ ...valid, attendees: [] }).success).toBe(false);
    expect(editMinutesBodySchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
  });

  it('rejects a missing or malformed expectedUpdatedAt', () => {
    const { expectedUpdatedAt: _omitted, ...rest } = valid;
    expect(editMinutesBodySchema.safeParse(rest).success).toBe(false);
    expect(
      editMinutesBodySchema.safeParse({ ...valid, expectedUpdatedAt: '10/12/2026' }).success,
    ).toBe(false);
  });

  it('rejects out-of-bound agenda and contributions', () => {
    expect(editMinutesBodySchema.safeParse({ ...valid, agenda: ['  '] }).success).toBe(false);
    expect(editMinutesBodySchema.safeParse({ ...valid, agenda: ['x'.repeat(501)] }).success).toBe(
      false,
    );
    expect(
      editMinutesBodySchema.safeParse({ ...valid, agenda: Array.from({ length: 51 }, () => 'p') })
        .success,
    ).toBe(false);
    expect(
      editMinutesBodySchema.safeParse({
        ...valid,
        contributions: Array.from({ length: 201 }, () => ({ id: 'c-1', text: '' })),
      }).success,
    ).toBe(false);
    expect(
      editMinutesBodySchema.safeParse({
        ...valid,
        contributions: [{ id: 'c-1', text: 'x'.repeat(20_001) }],
      }).success,
    ).toBe(false);
  });

  it('rejects a contribution that mixes an id with a kind or has an invalid kind', () => {
    expect(
      editMinutesBodySchema.safeParse({
        ...valid,
        contributions: [{ id: 'c-1', kind: 'OE', text: '' }],
      }).success,
    ).toBe(false);
    expect(
      editMinutesBodySchema.safeParse({
        ...valid,
        contributions: [{ kind: 'OPEN_QUESTION', code: 'x', text: '' }],
      }).success,
    ).toBe(false);
    expect(
      editMinutesBodySchema.safeParse({ ...valid, contributions: [{ kind: 'OE', text: '' }] })
        .success,
    ).toBe(false);
  });

  it('validates the id param and the empty query', () => {
    expect(minutesIdParamSchema.safeParse({ id: 'min-1' }).success).toBe(true);
    expect(minutesIdParamSchema.safeParse({ id: 'a'.repeat(65) }).success).toBe(false);
    expect(minutesIdParamSchema.safeParse({ id: 'min-1', extra: 1 }).success).toBe(false);
    expect(editMinutesQuerySchema.safeParse({}).success).toBe(true);
    expect(editMinutesQuerySchema.safeParse({ page: 1 }).success).toBe(false);
  });

  it('accepts reviewSnapshot and returnComment in minutesDtoSchema when populated', () => {
    const validSnapshot = {
      frozenAt: '2026-12-12T09:00:00.000Z',
      signers: [
        { fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' as const },
        { fullName: 'Ing. Carlos Vega', degree: null, position: 'MEMBER' as const },
      ],
      evidences: [
        {
          evidenceId: 'ev-1',
          order: 1,
          description: 'Foto de la sesión',
          fileName: 'foto.jpg',
          mimeType: 'image/jpeg' as const,
          sizeBytes: 1024,
        },
      ],
      omittedEvidenceCount: 0,
    };
    expect(
      minutesDtoSchema.safeParse(
        buildDto({
          status: 'IN_REVIEW',
          reviewSnapshot: validSnapshot,
          returnComment: 'Observación previa',
        }),
      ).success,
    ).toBe(true);

    // Rechaza si faltan evidences u omittedEvidenceCount o si se filtra sha256
    const { evidences: _ev, ...withoutEvidences } = validSnapshot;
    expect(
      minutesDtoSchema.safeParse(
        buildDto({ status: 'IN_REVIEW', reviewSnapshot: withoutEvidences }),
      ).success,
    ).toBe(false);
    expect(
      minutesDtoSchema.safeParse(
        buildDto({
          status: 'IN_REVIEW',
          reviewSnapshot: {
            ...validSnapshot,
            evidences: [{ ...validSnapshot.evidences[0], sha256: 'a'.repeat(64) }],
          },
        }),
      ).success,
    ).toBe(false);
  });

  it('validates submitMinutesForReviewBodySchema and rejects unknown fields or invalid timestamp', () => {
    expect(
      submitMinutesForReviewBodySchema.safeParse({
        expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
      }).success,
    ).toBe(true);
    expect(
      submitMinutesForReviewBodySchema.safeParse({
        expectedUpdatedAt: 'not-a-date',
      }).success,
    ).toBe(false);
    expect(
      submitMinutesForReviewBodySchema.safeParse({
        expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
        extra: true,
      }).success,
    ).toBe(false);
  });

  it('validates returnMinutesToDraftBodySchema and enforces trimmed comment bounds', () => {
    const ok = returnMinutesToDraftBodySchema.safeParse({
      expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
      comment: '  Revisar punto 2  ',
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.comment).toBe('Revisar punto 2');
    }

    expect(
      returnMinutesToDraftBodySchema.safeParse({
        expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
        comment: '',
      }).success,
    ).toBe(false);
    expect(
      returnMinutesToDraftBodySchema.safeParse({
        expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
        comment: '   \n ',
      }).success,
    ).toBe(false);
    expect(
      returnMinutesToDraftBodySchema.safeParse({
        expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
        comment: 'a'.repeat(1001),
      }).success,
    ).toBe(false);
    expect(
      returnMinutesToDraftBodySchema.safeParse({
        expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
        comment: 'a'.repeat(1000),
      }).success,
    ).toBe(true);
    expect(
      returnMinutesToDraftBodySchema.safeParse({
        expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
        comment: 'Válido',
        extra: 1,
      }).success,
    ).toBe(false);
  });

  it('accepts a signed minutes dto with its signature and rejects malformed hashes', () => {
    const signature = {
      signedAt: '2026-12-14T16:45:00.000Z',
      signedById: 'user-pres',
      sha256: 'b'.repeat(64),
      sizeBytes: 2048,
    };
    expect(minutesDtoSchema.safeParse(buildDto({ status: 'SIGNED', signature })).success).toBe(
      true,
    );
    expect(minutesSignatureSchema.safeParse({ ...signature, sha256: 'xyz' }).success).toBe(false);
    expect(minutesSignatureSchema.safeParse({ ...signature, sizeBytes: 0 }).success).toBe(false);
    expect(minutesSignatureSchema.safeParse({ ...signature, url: 'https://x.test' }).success).toBe(
      false,
    );
    expect(minutesDtoSchema.safeParse({ ...buildDto(), signature: undefined }).success).toBe(false);
  });

  it('validates signMinutesQuerySchema and rejects unknown fields or invalid timestamp', () => {
    expect(
      signMinutesQuerySchema.safeParse({ expectedUpdatedAt: '2026-12-11T10:30:00.000Z' }).success,
    ).toBe(true);
    expect(signMinutesQuerySchema.safeParse({}).success).toBe(false);
    expect(signMinutesQuerySchema.safeParse({ expectedUpdatedAt: 'ayer' }).success).toBe(false);
    expect(
      signMinutesQuerySchema.safeParse({
        expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
        fileName: 'a.pdf',
      }).success,
    ).toBe(false);
  });

  it('limits the signed pdf to 10 MiB of application/pdf', () => {
    expect(MINUTES_SIGNED_PDF_MIME_TYPE).toBe('application/pdf');
    expect(MINUTES_SIGNED_PDF_MAX_BYTES).toBe(10_485_760);
  });
});

describe('minutes correction contracts (HU-046)', () => {
  it('requires correctionReason and replacedByMinutesId in the dto, allowing null', () => {
    expect(minutesDtoSchema.safeParse(buildDto()).success).toBe(true);
    expect(
      minutesDtoSchema.safeParse(
        buildDto({ correctedMinutesId: 'min-0', correctionReason: 'Fecha errónea' }),
      ).success,
    ).toBe(true);
    expect(minutesDtoSchema.safeParse(buildDto({ replacedByMinutesId: 'min-2' })).success).toBe(
      true,
    );
    expect(minutesDtoSchema.safeParse({ ...buildDto(), correctionReason: undefined }).success).toBe(
      false,
    );
    expect(
      minutesDtoSchema.safeParse({ ...buildDto(), replacedByMinutesId: undefined }).success,
    ).toBe(false);
  });

  it('validates correctMinutesBodySchema trimming the reason', () => {
    const parsed = correctMinutesBodySchema.safeParse({ reason: '  Fecha errónea  ' });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.reason).toBe('Fecha errónea');
    expect(
      correctMinutesBodySchema.safeParse({
        reason: 'x'.repeat(MAX_MINUTES_CORRECTION_REASON_LENGTH),
      }).success,
    ).toBe(true);
  });

  it('rejects an empty, blank, too long or non string reason and unknown fields', () => {
    expect(correctMinutesBodySchema.safeParse({}).success).toBe(false);
    expect(correctMinutesBodySchema.safeParse({ reason: '' }).success).toBe(false);
    expect(correctMinutesBodySchema.safeParse({ reason: '   ' }).success).toBe(false);
    expect(
      correctMinutesBodySchema.safeParse({
        reason: 'x'.repeat(MAX_MINUTES_CORRECTION_REASON_LENGTH + 1),
      }).success,
    ).toBe(false);
    expect(correctMinutesBodySchema.safeParse({ reason: 42 }).success).toBe(false);
    expect(correctMinutesBodySchema.safeParse({ reason: 'ok', status: 'VOIDED' }).success).toBe(
      false,
    );
  });

  it('rejects any query field in correctMinutesQuerySchema', () => {
    expect(correctMinutesQuerySchema.safeParse({}).success).toBe(true);
    expect(correctMinutesQuerySchema.safeParse({ force: '1' }).success).toBe(false);
  });
});

describe('minutes pdf download contracts (HU-047)', () => {
  it('validates downloadMinutesPdfParamsSchema and rejects empty, overlong or unknown fields', () => {
    expect(downloadMinutesPdfParamsSchema.safeParse({ id: 'min-1' }).success).toBe(true);
    expect(downloadMinutesPdfParamsSchema.safeParse({ id: 'a'.repeat(64) }).success).toBe(true);
    expect(downloadMinutesPdfParamsSchema.safeParse({ id: '' }).success).toBe(false);
    expect(downloadMinutesPdfParamsSchema.safeParse({ id: 'a'.repeat(65) }).success).toBe(false);
    expect(downloadMinutesPdfParamsSchema.safeParse({ id: 'min-1', extra: 1 }).success).toBe(false);
  });

  it('rejects any query field in downloadMinutesPdfQuerySchema', () => {
    expect(downloadMinutesPdfQuerySchema.safeParse({}).success).toBe(true);
    expect(downloadMinutesPdfQuerySchema.safeParse({ format: 'pdf' }).success).toBe(false);
  });
});
