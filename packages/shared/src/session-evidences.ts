import { z } from 'zod';
import { SESSION_ID_MAX_LENGTH } from './sessions.js';

/** Límites de la evidencia de sesión (HU-041, RNF-013, RS-072): cliente y servidor usan los mismos. */
export const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const EVIDENCE_ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;
export const EVIDENCE_MAX_PER_SESSION = 30;
export const EVIDENCE_DESCRIPTION_MAX_LENGTH = 300;
export const EVIDENCE_FILE_NAME_MAX_LENGTH = 120;

export const EVIDENCE_LINK_MAX_LENGTH = 2048;

/** Tipos que llevan un archivo; `LINK` es una evidencia por enlace externo (RF-041). */
export const fileEvidenceKindSchema = z.enum(['PHOTO', 'SCREENSHOT', 'PDF']);
export type FileEvidenceKind = z.infer<typeof fileEvidenceKindSchema>;
export const evidenceKindSchema = z.enum(['PHOTO', 'SCREENSHOT', 'PDF', 'LINK']);
export type EvidenceKind = z.infer<typeof evidenceKindSchema>;

const evidenceIdSchema = z
  .string()
  .trim()
  .min(1, 'El identificador de la evidencia es obligatorio')
  .max(
    SESSION_ID_MAX_LENGTH,
    `El identificador no puede exceder ${SESSION_ID_MAX_LENGTH} caracteres`,
  );

export const evidenceIdParamSchema = z.object({ id: evidenceIdSchema }).strict();
export type EvidenceIdParam = z.infer<typeof evidenceIdParamSchema>;

const evidenceDescriptionSchema = z
  .string()
  .trim()
  .min(1, 'La descripción es obligatoria')
  .max(
    EVIDENCE_DESCRIPTION_MAX_LENGTH,
    `La descripción no puede superar los ${EVIDENCE_DESCRIPTION_MAX_LENGTH} caracteres`,
  );

/** Rechaza separadores de ruta y caracteres de control (sin expresión regular). */
function hasUnsafeFileNameChars(value: string): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f || char === '/' || char === '\\') {
      return true;
    }
  }
  return false;
}

const evidenceFileNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre del archivo es obligatorio')
  .max(
    EVIDENCE_FILE_NAME_MAX_LENGTH,
    `El nombre del archivo no puede superar los ${EVIDENCE_FILE_NAME_MAX_LENGTH} caracteres`,
  )
  .refine(
    (value) => !hasUnsafeFileNameChars(value) && !value.includes('..'),
    'El nombre del archivo contiene caracteres no permitidos',
  );

/** Metadatos de la subida: el archivo viaja como cuerpo binario y estos datos en la query (D2). */
export const uploadSessionEvidenceQuerySchema = z
  .object({
    kind: fileEvidenceKindSchema,
    description: evidenceDescriptionSchema,
    fileName: evidenceFileNameSchema,
  })
  .strict();
export type UploadSessionEvidenceQuery = z.infer<typeof uploadSessionEvidenceQuerySchema>;

/** Solo enlaces http(s): se rechazan `javascript:`, `data:` y similares. */
function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/** Cuerpo JSON para registrar una evidencia por enlace (sin archivo). */
export const addSessionEvidenceLinkBodySchema = z
  .object({
    description: evidenceDescriptionSchema,
    url: z
      .string()
      .trim()
      .min(1, 'El enlace es obligatorio')
      .max(
        EVIDENCE_LINK_MAX_LENGTH,
        `El enlace no puede superar los ${EVIDENCE_LINK_MAX_LENGTH} caracteres`,
      )
      .refine(isHttpUrl, 'El enlace debe empezar con http:// o https://'),
  })
  .strict();
export type AddSessionEvidenceLinkBody = z.infer<typeof addSessionEvidenceLinkBodySchema>;

export const sessionEvidenceDtoSchema = z
  .object({
    id: z.string(),
    sessionId: z.string(),
    kind: evidenceKindSchema,
    description: z.string(),
    fileName: z.string().nullable(),
    url: z.string(),
    mimeType: z.enum(EVIDENCE_ALLOWED_MIME_TYPES).nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable(),
    uploadedById: z.string(),
    frozen: z.boolean(),
    createdAt: z.string(),
  })
  .strict();
export type SessionEvidenceDto = z.infer<typeof sessionEvidenceDtoSchema>;

export const listSessionEvidencesResponseSchema = z
  .object({ items: z.array(sessionEvidenceDtoSchema) })
  .strict();
export type ListSessionEvidencesResponse = z.infer<typeof listSessionEvidencesResponseSchema>;
