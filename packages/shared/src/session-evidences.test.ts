import { describe, expect, it } from 'vitest';
import {
  addSessionEvidenceLinkBodySchema,
  EVIDENCE_ALLOWED_MIME_TYPES,
  EVIDENCE_DESCRIPTION_MAX_LENGTH,
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_PER_SESSION,
  evidenceIdParamSchema,
  listSessionEvidencesResponseSchema,
  sessionEvidenceDtoSchema,
  uploadSessionEvidenceQuerySchema,
} from './session-evidences.js';

const VALID_QUERY = { kind: 'PHOTO', description: 'Foto de la reunión', fileName: 'foto.jpg' };

const VALID_DTO = {
  id: 'ev-1',
  sessionId: 'sess-1',
  kind: 'PHOTO',
  description: 'Foto de la reunión',
  fileName: 'foto.jpg',
  url: 'https://files.example.test/foto.jpg',
  mimeType: 'image/jpeg',
  sizeBytes: 2_097_152,
  sha256: 'a'.repeat(64),
  uploadedById: 'user-1',
  frozen: false,
  createdAt: '2026-12-02T10:00:00.000Z',
};

describe('evidence limits', () => {
  it('fixes the shared upload limits', () => {
    expect(EVIDENCE_MAX_BYTES).toBe(10_485_760);
    expect(EVIDENCE_ALLOWED_MIME_TYPES).toEqual(['image/jpeg', 'image/png', 'application/pdf']);
    expect(EVIDENCE_MAX_PER_SESSION).toBe(30);
  });
});

describe('uploadSessionEvidenceQuerySchema', () => {
  it('accepts a complete query and trims text', () => {
    const parsed = uploadSessionEvidenceQuerySchema.parse({
      ...VALID_QUERY,
      description: '  Foto  ',
    });
    expect(parsed.description).toBe('Foto');
  });

  it('accepts the minimum valid query', () => {
    expect(
      uploadSessionEvidenceQuerySchema.parse({ kind: 'PDF', description: 'a', fileName: 'a' }),
    ).toEqual({ kind: 'PDF', description: 'a', fileName: 'a' });
  });

  it('rejects empty and over-long descriptions', () => {
    expect(
      uploadSessionEvidenceQuerySchema.safeParse({ ...VALID_QUERY, description: '   ' }).success,
    ).toBe(false);
    expect(
      uploadSessionEvidenceQuerySchema.safeParse({
        ...VALID_QUERY,
        description: 'x'.repeat(EVIDENCE_DESCRIPTION_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
  });

  it.each(['../secreto.jpg', 'a/b.jpg', 'a\b.jpg', 'a\u0000b.jpg', 'a..b.jpg'])(
    'rejects the unsafe file name %j',
    (fileName) => {
      expect(uploadSessionEvidenceQuerySchema.safeParse({ ...VALID_QUERY, fileName }).success).toBe(
        false,
      );
    },
  );

  it('rejects unknown kinds and unknown fields', () => {
    expect(
      uploadSessionEvidenceQuerySchema.safeParse({ ...VALID_QUERY, kind: 'LINK' }).success,
    ).toBe(false);
    expect(uploadSessionEvidenceQuerySchema.safeParse({ ...VALID_QUERY, extra: 1 }).success).toBe(
      false,
    );
  });
});

describe('evidenceIdParamSchema', () => {
  it('accepts an id and rejects empty, long and unknown params', () => {
    expect(evidenceIdParamSchema.parse({ id: ' ev-1 ' })).toEqual({ id: 'ev-1' });
    expect(evidenceIdParamSchema.safeParse({ id: '' }).success).toBe(false);
    expect(evidenceIdParamSchema.safeParse({ id: 'x'.repeat(65) }).success).toBe(false);
    expect(evidenceIdParamSchema.safeParse({ id: 'ev-1', other: 1 }).success).toBe(false);
  });
});

describe('sessionEvidenceDtoSchema', () => {
  it('accepts a complete dto (frozen or not) and a list', () => {
    expect(sessionEvidenceDtoSchema.parse(VALID_DTO)).toEqual(VALID_DTO);
    expect(sessionEvidenceDtoSchema.parse({ ...VALID_DTO, frozen: true }).frozen).toBe(true);
    expect(listSessionEvidencesResponseSchema.parse({ items: [] })).toEqual({ items: [] });
    expect(listSessionEvidencesResponseSchema.parse({ items: [VALID_DTO] }).items).toHaveLength(1);
  });

  it('rejects a negative size, a malformed hash, missing frozen and a disallowed mime type', () => {
    expect(sessionEvidenceDtoSchema.safeParse({ ...VALID_DTO, sizeBytes: -1 }).success).toBe(false);
    expect(sessionEvidenceDtoSchema.safeParse({ ...VALID_DTO, sha256: 'xyz' }).success).toBe(false);
    const { frozen: _omitted, ...withoutFrozen } = VALID_DTO;
    expect(sessionEvidenceDtoSchema.safeParse(withoutFrozen).success).toBe(false);
    expect(sessionEvidenceDtoSchema.safeParse({ ...VALID_DTO, frozen: 'no' }).success).toBe(false);
    expect(
      sessionEvidenceDtoSchema.safeParse({ ...VALID_DTO, mimeType: 'application/x-msdownload' })
        .success,
    ).toBe(false);
  });
});

describe('addSessionEvidenceLinkBodySchema', () => {
  const valid = { description: 'Grabación de la reunión', url: ' https://meet.example.test/abc ' };

  it('accepts an http(s) link and trims it', () => {
    expect(addSessionEvidenceLinkBodySchema.parse(valid).url).toBe('https://meet.example.test/abc');
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,hi',
    'ftp://example.test/a',
    'no es un enlace',
    '',
  ])('rejects %j', (url) => {
    expect(addSessionEvidenceLinkBodySchema.safeParse({ ...valid, url }).success).toBe(false);
  });

  it('rejects a missing description, a long link and unknown fields', () => {
    expect(addSessionEvidenceLinkBodySchema.safeParse({ ...valid, description: ' ' }).success).toBe(
      false,
    );
    const longUrl = `https://example.test/${'a'.repeat(2048)}`;
    expect(addSessionEvidenceLinkBodySchema.safeParse({ ...valid, url: longUrl }).success).toBe(
      false,
    );
    expect(addSessionEvidenceLinkBodySchema.safeParse({ ...valid, kind: 'LINK' }).success).toBe(
      false,
    );
  });

  it('accepts a link evidence in the dto with null file fields', () => {
    const dto = {
      ...VALID_DTO,
      kind: 'LINK',
      url: 'https://meet.example.test/abc',
      fileName: null,
      mimeType: null,
      sizeBytes: null,
      sha256: null,
    };
    expect(sessionEvidenceDtoSchema.parse(dto).kind).toBe('LINK');
  });
});
