import {
  MINUTES_EVIDENCE_ALLOWED_KINDS,
  MINUTES_EVIDENCE_ALLOWED_MIME_TYPES,
  MINUTES_EVIDENCE_MAX_IMAGE_BYTES,
  MINUTES_EVIDENCE_MAX_IMAGES,
  type FrozenMinutesEvidenceMetadata,
  type MinutesEvidenceAllowedKind,
  type MinutesEvidenceAllowedMimeType,
} from '@sigoa/shared';

export interface SelectMinutesEvidenceCandidate {
  readonly id: string;
  readonly kind: string;
  readonly description: string;
  readonly fileName: string | null;
  readonly mimeType: string | null;
  readonly sizeBytes: number | null;
  readonly sha256: string | null;
  readonly createdAt: Date;
}

export interface SelectMinutesEvidenceLimits {
  readonly maxImages?: number;
  readonly maxImageBytes?: number;
}

export interface SelectMinutesEvidenceResult {
  readonly included: readonly FrozenMinutesEvidenceMetadata[];
  readonly omittedCount: number;
}

const ALLOWED_KIND_SET = new Set<string>(MINUTES_EVIDENCE_ALLOWED_KINDS);
const ALLOWED_MIME_SET = new Set<string>(MINUTES_EVIDENCE_ALLOWED_MIME_TYPES);

/**
 * Selecciona las evidencias de imagen (`PHOTO` y `SCREENSHOT` en JPEG o PNG) que caben en el PDF
 * del acta respetando el orden de carga (`createdAt`, luego `id`) y los topes de cantidad y peso
 * (HU-093, CA5, RF-047). Enlaces y PDF no cuentan como omitidos.
 */
export function selectMinutesEvidenceImages(
  evidences: readonly SelectMinutesEvidenceCandidate[],
  limits: SelectMinutesEvidenceLimits = {},
): SelectMinutesEvidenceResult {
  const maxImages = limits.maxImages ?? MINUTES_EVIDENCE_MAX_IMAGES;
  const maxImageBytes = limits.maxImageBytes ?? MINUTES_EVIDENCE_MAX_IMAGE_BYTES;

  const imageCandidates = evidences
    .filter(
      (item) =>
        ALLOWED_KIND_SET.has(item.kind) &&
        item.mimeType !== null &&
        ALLOWED_MIME_SET.has(item.mimeType),
    )
    .slice()
    .sort((left, right) => {
      const timeDiff = left.createdAt.getTime() - right.createdAt.getTime();
      if (timeDiff !== 0) {
        return timeDiff;
      }
      return left.id.localeCompare(right.id);
    });

  const included: FrozenMinutesEvidenceMetadata[] = [];
  let omittedCount = 0;

  for (const item of imageCandidates) {
    const validFile =
      item.fileName !== null &&
      item.sha256 !== null &&
      item.sizeBytes !== null &&
      item.sizeBytes >= 0 &&
      item.sizeBytes <= maxImageBytes;

    if (!validFile || included.length >= maxImages) {
      omittedCount += 1;
      continue;
    }

    included.push({
      evidenceId: item.id,
      order: included.length + 1,
      kind: item.kind as MinutesEvidenceAllowedKind,
      description: item.description,
      fileName: item.fileName!,
      mimeType: item.mimeType as MinutesEvidenceAllowedMimeType,
      sizeBytes: item.sizeBytes!,
      sha256: item.sha256!,
    });
  }

  return { included, omittedCount };
}
