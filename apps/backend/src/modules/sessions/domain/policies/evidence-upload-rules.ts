import {
  EVIDENCE_DESCRIPTION_MAX_LENGTH,
  EVIDENCE_FILE_NAME_MAX_LENGTH,
  EVIDENCE_LINK_MAX_LENGTH,
  type FileEvidenceKind,
} from '@sigoa/shared';
import { InvalidSessionEvidenceError } from '../errors/invalid-session-evidence-error.js';

const IMAGE_MIME_TYPES: readonly string[] = ['image/jpeg', 'image/png'];
const PDF_MIME_TYPE = 'application/pdf';

export interface EvidenceMetadataInput {
  readonly kind: FileEvidenceKind;
  readonly mimeType: string;
  readonly description: string;
  readonly fileName: string;
}

export interface EvidenceMetadata {
  readonly description: string;
  readonly fileName: string;
}

export function normalizeEvidenceDescription(value: string): string {
  const description = value.trim();
  if (description.length === 0) {
    throw new InvalidSessionEvidenceError('La descripción de la evidencia es obligatoria.');
  }
  if (description.length > EVIDENCE_DESCRIPTION_MAX_LENGTH) {
    throw new InvalidSessionEvidenceError(
      `La descripción no puede superar los ${EVIDENCE_DESCRIPTION_MAX_LENGTH} caracteres.`,
    );
  }
  return description;
}

/** Valida el enlace de una evidencia: solo http(s) y de longitud acotada (RF-041). */
export function normalizeEvidenceLink(value: string): string {
  const url = value.trim();
  if (url.length === 0 || url.length > EVIDENCE_LINK_MAX_LENGTH) {
    throw new InvalidSessionEvidenceError(
      `El enlace debe tener entre 1 y ${EVIDENCE_LINK_MAX_LENGTH} caracteres.`,
    );
  }
  let protocol: string;
  try {
    protocol = new URL(url).protocol;
  } catch {
    throw new InvalidSessionEvidenceError('El enlace de la evidencia no es válido.');
  }
  if (protocol !== 'http:' && protocol !== 'https:') {
    throw new InvalidSessionEvidenceError('El enlace debe empezar con http:// o https://.');
  }
  return url;
}

/**
 * Valida y normaliza los metadatos de una evidencia (HU-041, RF-041): descripción obligatoria,
 * nombre acotado y coherencia entre el tipo elegido y el formato real del archivo.
 */
export function validateEvidenceMetadata(input: EvidenceMetadataInput): EvidenceMetadata {
  const description = normalizeEvidenceDescription(input.description);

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
