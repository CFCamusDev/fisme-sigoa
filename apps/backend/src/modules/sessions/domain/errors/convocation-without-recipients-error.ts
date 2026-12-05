import { ConflictError } from '../../../../shared/errors/app-error.js';

export class ConvocationWithoutRecipientsError extends ConflictError {
  constructor() {
    super('Ninguna persona de la lista tiene correo; no hay a quién convocar.');
  }
}
