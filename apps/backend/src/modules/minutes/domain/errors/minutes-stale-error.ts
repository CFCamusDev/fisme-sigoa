import { ConflictError } from '../../../../shared/errors/app-error.js';

/** Otra persona guardó el acta después de que la persona usuaria la leyó (control optimista). */
export class MinutesStaleError extends ConflictError {
  constructor() {
    super('El acta cambió desde que la abriste. Revisa los cambios y vuelve a guardar.');
  }
}
