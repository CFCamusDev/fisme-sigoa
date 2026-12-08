import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/errors/app-error.js';

export class InvalidAchievementWeightsError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class InvalidAchievementInputError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class ResultsSemesterNotFoundError extends NotFoundError {
  constructor(semesterCode: string) {
    super(`No se encontró el semestre «${semesterCode}».`);
  }
}

export class ResultsVersionConflictError extends ConflictError {
  constructor(baseVersion: number, currentVersion: number) {
    super(
      `Los resultados ya cambiaron: usted partió de la versión ${baseVersion} y la vigente es la ${currentVersion}. Actualice la pantalla e inténtelo de nuevo.`,
    );
  }
}

export class ResultsClosedError extends ConflictError {
  constructor(semesterCode: string) {
    super(
      `Los resultados del semestre «${semesterCode}» están cerrados y no se pueden recalcular.`,
    );
  }
}

export class NoResultsDataError extends ConflictError {
  constructor(semesterCode: string) {
    super(
      `El semestre «${semesterCode}» aún no tiene mediciones revisadas ni encuestas indirectas cerradas para calcular resultados.`,
    );
  }
}
