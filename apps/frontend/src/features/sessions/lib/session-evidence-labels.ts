import {
  EVIDENCE_ALLOWED_MIME_TYPES,
  EVIDENCE_LINK_MAX_LENGTH,
  EVIDENCE_MAX_BYTES,
  type EvidenceKind,
  type FileEvidenceKind,
} from '@sigoa/shared';

export const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  PHOTO: 'Foto',
  SCREENSHOT: 'Captura de pantalla',
  PDF: 'Documento PDF',
  LINK: 'Enlace',
};

export const EVIDENCE_KIND_OPTIONS: readonly FileEvidenceKind[] = ['PHOTO', 'SCREENSHOT', 'PDF'];

export const SESSION_EVIDENCE_FREEZE_NOTICE =
  'Solo las fotos y capturas incluidas en el acta quedan protegidas cuando el acta pasa a En revisión y se marcan «En acta». Los enlaces, los archivos PDF y las imágenes que superan el tope de cantidad o de peso no forman parte del acta y pueden eliminarse.';

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.pdf'] as const;

export interface EvidenceFileCandidate {
  readonly name: string;
  readonly size: number;
  readonly type: string;
}

/**
 * Valida en el cliente el archivo de la evidencia (RNF-013): obligatorio, no vacío, de un tipo
 * permitido y de hasta 10 MB. El servidor repite la validación (firma real del archivo).
 * Devuelve el mensaje para el usuario o `null` si es aceptable.
 */
export function validateEvidenceFile(
  file: EvidenceFileCandidate | null | undefined,
): string | null {
  if (!file) {
    return 'Selecciona el archivo de la evidencia.';
  }
  if (file.size === 0) {
    return 'El archivo está vacío. Selecciona otro archivo.';
  }
  const lowerName = file.name.toLowerCase();
  const typeAllowed = (EVIDENCE_ALLOWED_MIME_TYPES as readonly string[]).includes(file.type);
  const extensionAllowed = ALLOWED_EXTENSIONS.some((extension) => lowerName.endsWith(extension));
  if (!typeAllowed || !extensionAllowed) {
    return 'Solo se permiten archivos JPG, PNG o PDF.';
  }
  if (file.size > EVIDENCE_MAX_BYTES) {
    return 'El archivo no puede pasar de 10 MB.';
  }
  return null;
}

/** Valida el enlace en el cliente: obligatorio y http(s). El servidor repite la validación. */
export function validateEvidenceLink(value: string): string | null {
  const url = value.trim();
  if (url.length === 0) {
    return 'El enlace es obligatorio.';
  }
  if (url.length > EVIDENCE_LINK_MAX_LENGTH) {
    return `El enlace no puede superar los ${EVIDENCE_LINK_MAX_LENGTH} caracteres.`;
  }
  try {
    const { protocol } = new URL(url);
    if (protocol === 'http:' || protocol === 'https:') {
      return null;
    }
  } catch {
    // Se informa abajo.
  }
  return 'El enlace debe empezar con http:// o https://.';
}

/** Nombre corto para mostrar un enlace: su dominio. */
export function linkHostLabel(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

/** Tipo de evidencia sugerido según el tipo del archivo elegido. */
export function suggestEvidenceKind(mimeType: string): FileEvidenceKind {
  return mimeType === 'application/pdf' ? 'PDF' : 'PHOTO';
}

/** Coherencia tipo de evidencia ↔ archivo (igual que el servidor). */
export function isKindCompatible(kind: FileEvidenceKind, mimeType: string): boolean {
  return kind === 'PDF' ? mimeType === 'application/pdf' : mimeType !== 'application/pdf';
}

export function formatEvidenceSize(bytes: number): string {
  const format = (value: number) =>
    new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 }).format(value);
  if (bytes < 1024) {
    return `${format(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${format(bytes / 1024)} KB`;
  }
  return `${format(bytes / (1024 * 1024))} MB`;
}

const UPLOADED_AT_FORMAT = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Lima',
});

export function formatEvidenceDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : UPLOADED_AT_FORMAT.format(date);
}
