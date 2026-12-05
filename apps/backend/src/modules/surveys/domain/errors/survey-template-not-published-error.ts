import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyTemplateNotPublishedError extends ConflictError {
  constructor(templateCode: string) {
    super(`La plantilla «${templateCode}» no tiene una versión publicada disponible.`);
  }
}
