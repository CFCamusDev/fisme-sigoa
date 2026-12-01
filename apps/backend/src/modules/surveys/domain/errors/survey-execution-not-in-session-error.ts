import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyExecutionNotInSessionError extends ConflictError {
  constructor(executionId: string, sessionId: string) {
    super(`La ejecución «${executionId}» no está vinculada a la sesión «${sessionId}».`);
  }
}
