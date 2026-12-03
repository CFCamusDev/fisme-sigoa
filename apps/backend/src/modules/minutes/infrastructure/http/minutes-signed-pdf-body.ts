import { MINUTES_SIGNED_PDF_MAX_BYTES, MINUTES_SIGNED_PDF_MIME_TYPE } from '@sigoa/shared';
import express, { type RequestHandler } from 'express';
import { ValidationError } from '../../../../shared/errors/app-error.js';

/**
 * Lee el cuerpo binario del PDF firmado (`application/pdf`, RF-045). Se monta **después** de autenticar
 * y autorizar: un usuario sin permiso no hace que el servidor lea ni almacene el archivo. El error de
 * tamaño de `body-parser` se traduce a 400.
 */
export function minutesSignedPdfBody(): RequestHandler {
  const parser = express.raw({
    type: [MINUTES_SIGNED_PDF_MIME_TYPE],
    limit: MINUTES_SIGNED_PDF_MAX_BYTES,
  });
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
