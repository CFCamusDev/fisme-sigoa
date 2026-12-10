import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class DashboardSemesterNotFoundError extends NotFoundError {
  constructor(semesterCode: string) {
    super(`No se encontró el semestre «${semesterCode}».`);
  }
}
