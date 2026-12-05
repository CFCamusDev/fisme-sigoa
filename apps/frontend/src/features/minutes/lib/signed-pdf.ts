import { MINUTES_SIGNED_PDF_MAX_BYTES, MINUTES_SIGNED_PDF_MIME_TYPE } from '@sigoa/shared';

export interface SignedPdfCandidate {
  readonly name: string;
  readonly size: number;
  readonly type: string;
}

/**
 * Valida en el cliente el PDF firmado del acta (RF-045): obligatorio, no vacío, PDF por tipo y extensión
 * y dentro del límite compartido con el servidor, que repite la validación (firma `%PDF`).
 * Devuelve el mensaje para el usuario o `null` si el archivo es aceptable.
 */
export function validateSignedMinutesPdf(
  file: SignedPdfCandidate | null | undefined,
): string | null {
  if (!file) {
    return 'Selecciona el PDF firmado del acta.';
  }
  if (file.size === 0) {
    return 'El archivo está vacío. Selecciona el PDF firmado del acta.';
  }
  const isPdf =
    file.type === MINUTES_SIGNED_PDF_MIME_TYPE && file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    return 'El archivo debe ser un PDF (.pdf).';
  }
  if (file.size > MINUTES_SIGNED_PDF_MAX_BYTES) {
    return 'El PDF no puede pasar de 10 MB.';
  }
  return null;
}

/** Tamaño legible con `Intl` es-PE (p. ej. «1.5 MB»). */
export function formatMinutesFileSize(bytes: number): string {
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
