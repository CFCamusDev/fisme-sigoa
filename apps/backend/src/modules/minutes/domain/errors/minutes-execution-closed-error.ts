import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesExecutionClosedError extends ConflictError {
  constructor(
    action:
      'generar' | 'editar' | 'enviar a revisión' | 'devolver' | 'firmar' | 'corregir' = 'generar',
  ) {
    super(`No se puede ${action} el acta: algún proceso de la sesión está cerrado o anulado.`);
  }
}
