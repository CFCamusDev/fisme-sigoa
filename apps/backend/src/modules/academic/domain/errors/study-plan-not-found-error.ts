import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class StudyPlanNotFoundError extends NotFoundError {
  constructor(studyPlanId: string) {
    super(`No se encontró el plan de estudios con ID «${studyPlanId}».`);
  }
}
