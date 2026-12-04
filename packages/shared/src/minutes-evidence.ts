/**
 * Límites técnicos y tipos compartidos para las evidencias fotográficas en el PDF del acta
 * (HU-093, RF-047, RNF-021, D2). No son parámetros de negocio (RN-005): son límites de render.
 */
export const MINUTES_EVIDENCE_MAX_IMAGES = 10;
export const MINUTES_EVIDENCE_MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export const MINUTES_EVIDENCE_ALLOWED_KINDS = ['PHOTO', 'SCREENSHOT'] as const;
export type MinutesEvidenceAllowedKind = (typeof MINUTES_EVIDENCE_ALLOWED_KINDS)[number];

export const MINUTES_EVIDENCE_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png'] as const;
export type MinutesEvidenceAllowedMimeType = (typeof MINUTES_EVIDENCE_ALLOWED_MIME_TYPES)[number];

/** Metadatos congelados de una evidencia de imagen en el snapshot de revisión del acta. */
export interface FrozenMinutesEvidenceMetadata {
  readonly evidenceId: string;
  readonly order: number;
  readonly kind: MinutesEvidenceAllowedKind;
  readonly description: string;
  readonly fileName: string;
  readonly mimeType: MinutesEvidenceAllowedMimeType;
  readonly sizeBytes: number;
  readonly sha256: string;
}
