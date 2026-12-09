import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class SemesterNotFoundError extends NotFoundError {
  constructor(semesterId: string) {
    super(`No se encontró el semestre con ID «${semesterId}».`);
  }
}
