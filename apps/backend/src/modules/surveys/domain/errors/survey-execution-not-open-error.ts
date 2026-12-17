import { statusLabelEs } from '@sigoa/shared';
import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyExecutionNotOpenError extends ConflictError {
  constructor(executionName: string, status: string) {
    super(
      `La ejecución «${executionName}» está en estado ${statusLabelEs(status)} y no admite crear encuestas.`,
    );
  }
}
