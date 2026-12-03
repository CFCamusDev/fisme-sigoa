import {
  EVIDENCE_DESCRIPTION_MAX_LENGTH,
  EVIDENCE_FILE_NAME_MAX_LENGTH,
  type EvidenceKind,
} from '@sigoa/shared';
import { InvalidSessionEvidenceError } from '../errors/invalid-session-evidence-error.js';

const IMAGE_MIME_TYPES: readonly string[] = ['image/jpeg', 'image/png'];
const PDF_MIME_TYPE = 'application/pdf';

export interface EvidenceMetadataInput {
  readonly kind: EvidenceKind;
  readonly mimeType: string;
  readonly description: string;
  readonly fileName: string;
}

export interface EvidenceMetadata {
  readonly description: string;
  readonly fileName: string;
}

/**
 * Valida y normaliza los metadatos de una evidencia (HU-041, RF-041): descripción obligatoria,
 * nombre acotado y coherencia entre el tipo elegido y el formato real del archivo.
 */
export function validateEvidenceMetadata(input: EvidenceMetadataInput): EvidenceMetadata {
  const description = input.description.trim();
  if (description.length === 0) {
    throw new InvalidSessionEvidenceError('La descripción de la evidencia es obligatoria.');
  }
  if (description.length > EVIDENCE_DESCRIPTION_MAX_LENGTH) {
    throw new InvalidSessionEvidenceError(
      `La descripción no puede superar los ${EVIDENCE_DESCRIPTION_MAX_LENGTH} caracteres.`,
    );
  }

  const fileName = input.fileName.trim();
  if (fileName.length === 0 || fileName.length > EVIDENCE_FILE_NAME_MAX_LENGTH) {
    throw new InvalidSessionEvidenceError(
      `El nombre del archivo debe tener entre 1 y ${EVIDENCE_FILE_NAME_MAX_LENGTH} caracteres.`,
    );
  }

  const isImageKind = input.kind === 'PHOTO' || input.kind === 'SCREENSHOT';
  if (isImageKind && !IMAGE_MIME_TYPES.includes(input.mimeType)) {
    throw new InvalidSessionEvidenceError('Una foto o captura debe ser una imagen JPG o PNG.');
  }
  if (input.kind === 'PDF' && input.mimeType !== PDF_MIME_TYPE) {
    throw new InvalidSessionEvidenceError('Una evidencia de tipo PDF debe ser un archivo PDF.');
  }

  return { description, fileName };
}
