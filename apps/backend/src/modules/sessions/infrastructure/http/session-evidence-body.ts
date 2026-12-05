import express, { type RequestHandler } from 'express';
import { EVIDENCE_ALLOWED_MIME_TYPES, EVIDENCE_MAX_BYTES } from '@sigoa/shared';
import { ValidationError } from '../../../../shared/errors/app-error.js';

/**
 * Lee el cuerpo binario de la evidencia (`image/jpeg`, `image/png` o `application/pdf`, D2). Se
 * monta **después** de autenticar y autorizar: un usuario sin permiso no hace que el servidor
 * almacene el archivo. El error de tamaño de `body-parser` se traduce a 400 (CA2).
 */
export function sessionEvidenceBody(): RequestHandler {
  const parser = express.raw({ type: [...EVIDENCE_ALLOWED_MIME_TYPES], limit: EVIDENCE_MAX_BYTES });
  return (req, res, next) => {
    parser(req, res, (error?: unknown) => {
      if (error && (error as { type?: string }).type === 'entity.too.large') {
        next(new ValidationError('El archivo excede el tamaño máximo permitido de 10 MB.'));
        return;
      }
      next(error);
    });
  };
}
