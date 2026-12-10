import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/errors/app-error.js';

export class BackupInProgressError extends ConflictError {
  constructor() {
    super('Ya hay un backup en curso. Espera a que termine para iniciar otro.');
  }
}

export class BackupNotFoundError extends NotFoundError {
  constructor() {
    super('No se encontró el backup indicado.');
  }
}

export class BackupNotCompletedError extends ConflictError {
  constructor() {
    super('El backup no está completo, por eso no se puede descargar.');
  }
}

export class BackupFileMissingError extends NotFoundError {
  constructor() {
    super('El archivo del backup ya no está disponible.');
  }
}

export class InvalidBackupFileNameError extends ValidationError {
  constructor() {
    super('El nombre del archivo de backup no es válido.');
  }
}
