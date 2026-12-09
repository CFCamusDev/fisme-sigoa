import { ConflictError } from '../../../../shared/errors/app-error.js';

export class StudyPlanAlreadyExistsError extends ConflictError {
  constructor(curriculumNumber: number, version: number) {
    super(
      `Ya existe un plan de estudios registrado con el currículo ${curriculumNumber} y versión ${version}.`,
    );
  }
}
