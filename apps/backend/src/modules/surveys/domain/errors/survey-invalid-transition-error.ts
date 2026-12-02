import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyInvalidTransitionError extends ConflictError {
  constructor(from: string, to: string) {
    super(`No se puede cambiar la encuesta del estado «${from}» al estado «${to}».`);
  }
}
