import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class MinutesIdNotFoundError extends NotFoundError {
  constructor(minutesId: string) {
    super(`El acta «${minutesId}» no existe.`);
  }
}
