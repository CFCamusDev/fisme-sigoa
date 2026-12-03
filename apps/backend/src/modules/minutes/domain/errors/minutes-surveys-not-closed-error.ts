import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesSurveysNotClosedError extends ConflictError {
  constructor(reason: string) {
    super(`No se puede generar el acta: ${reason}`);
  }
}
