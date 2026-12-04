import { MINUTES_EVIDENCE_MAX_IMAGE_BYTES, MINUTES_EVIDENCE_MAX_IMAGES } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import {
  selectMinutesEvidenceImages,
  type SelectMinutesEvidenceCandidate,
} from './select-minutes-evidence-images.js';

function makeCandidate(
  overrides: Partial<SelectMinutesEvidenceCandidate> = {},
): SelectMinutesEvidenceCandidate {
  return {
    id: 'ev-1',
    kind: 'PHOTO',
    description: 'Foto de la reunión',
    fileName: 'foto.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 1024,
    sha256: 'a'.repeat(64),
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    ...overrides,
  };
}

describe('selectMinutesEvidenceImages (HU-093, CA5)', () => {
  it('returns an empty list with zero omitted when there are no evidences', () => {
    expect(selectMinutesEvidenceImages([])).toEqual({
      included: [],
      omittedCount: 0,
    });
  });

  it('ignores links and PDFs without counting them as omitted', () => {
    const result = selectMinutesEvidenceImages([
      makeCandidate({
        id: 'ev-link',
        kind: 'LINK',
        fileName: null,
        mimeType: null,
        sizeBytes: null,
        sha256: null,
      }),
      makeCandidate({
        id: 'ev-pdf',
        kind: 'PDF',
        fileName: 'lista.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 20_000,
      }),
    ]);

    expect(result).toEqual({ included: [], omittedCount: 0 });
  });

  it('sorts PHOTO and SCREENSHOT images by upload order (createdAt, then id)', () => {
    const result = selectMinutesEvidenceImages([
      makeCandidate({
        id: 'ev-c',
        kind: 'SCREENSHOT',
        mimeType: 'image/png',
        fileName: 'captura.png',
        createdAt: new Date('2026-12-01T10:02:00.000Z'),
      }),
      makeCandidate({
        id: 'ev-b',
        createdAt: new Date('2026-12-01T10:01:00.000Z'),
      }),
      makeCandidate({
        id: 'ev-a',
        createdAt: new Date('2026-12-01T10:01:00.000Z'),
      }),
    ]);

    expect(result.included.map((item) => [item.evidenceId, item.order])).toEqual([
      ['ev-a', 1],
      ['ev-b', 2],
      ['ev-c', 3],
    ]);
    expect(result.omittedCount).toBe(0);
  });

  it('keeps upload order up to the count and weight limits and counts the omitted', () => {
    const candidates: SelectMinutesEvidenceCandidate[] = [
      // Exactamente en el tope de peso: se incluye
      makeCandidate({
        id: 'ev-exact',
        sizeBytes: MINUTES_EVIDENCE_MAX_IMAGE_BYTES,
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
      }),
      // Supera el tope de peso por 1 byte: se omite
      makeCandidate({
        id: 'ev-heavy',
        sizeBytes: MINUTES_EVIDENCE_MAX_IMAGE_BYTES + 1,
        createdAt: new Date('2026-12-01T10:00:30.000Z'),
      }),
      // Enlace y PDF: no se incluyen ni cuentan como omitidos
      makeCandidate({
        id: 'ev-link',
        kind: 'LINK',
        fileName: null,
        mimeType: null,
        sizeBytes: null,
        sha256: null,
        createdAt: new Date('2026-12-01T10:00:45.000Z'),
      }),
    ];

    // Agregamos 11 imágenes válidas adicionales (en total 12 válidas dentro del peso)
    for (let index = 1; index <= MINUTES_EVIDENCE_MAX_IMAGES + 1; index += 1) {
      candidates.push(
        makeCandidate({
          id: `ev-${String(index).padStart(2, '0')}`,
          createdAt: new Date(`2026-12-01T10:${String(index).padStart(2, '0')}:00.000Z`),
        }),
      );
    }

    const result = selectMinutesEvidenceImages(candidates);

    expect(result.included).toHaveLength(MINUTES_EVIDENCE_MAX_IMAGES);
    expect(result.included[0]?.evidenceId).toBe('ev-exact');
    expect(result.included.at(-1)?.evidenceId).toBe('ev-09');
    expect(result.included.map((item) => item.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // 1 por peso (ev-heavy) + 2 por cantidad (ev-10 y ev-11) = 3
    expect(result.omittedCount).toBe(3);
  });

  it('includes exactly the max count when all 10 images are within the weight limit', () => {
    const candidates = Array.from({ length: MINUTES_EVIDENCE_MAX_IMAGES }, (_, idx) =>
      makeCandidate({
        id: `ev-${String(idx + 1).padStart(2, '0')}`,
        sizeBytes: MINUTES_EVIDENCE_MAX_IMAGE_BYTES,
        createdAt: new Date(`2026-12-01T10:00:00.000Z`),
      }),
    );

    const result = selectMinutesEvidenceImages(candidates);

    expect(result.included).toHaveLength(MINUTES_EVIDENCE_MAX_IMAGES);
    expect(result.omittedCount).toBe(0);
  });

  it('breaks ties stably by id when createdAt timestamps are equal', () => {
    const sameDate = new Date('2026-12-01T10:00:00.000Z');
    const result = selectMinutesEvidenceImages([
      makeCandidate({ id: 'ev-z', createdAt: sameDate }),
      makeCandidate({ id: 'ev-a', createdAt: sameDate }),
      makeCandidate({ id: 'ev-m', createdAt: sameDate }),
    ]);

    expect(result.included.map((item) => item.evidenceId)).toEqual(['ev-a', 'ev-m', 'ev-z']);
  });
});
