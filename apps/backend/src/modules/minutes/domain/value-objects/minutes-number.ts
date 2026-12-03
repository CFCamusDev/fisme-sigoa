import { InvalidMinutesDataError } from '../errors/invalid-minutes-data-error.js';

const MIN_YEAR = 1900;
const MAX_YEAR = 2200;

export interface MinutesNumberProps {
  readonly programCode: string;
  readonly year: number;
  readonly sequence: number;
}

/**
 * Número correlativo del acta por programa y año (RS-026), p. ej. `AM-EPIS-01/2027`.
 * El correlativo lo asigna la persistencia; este objeto solo valida y da formato.
 */
export class MinutesNumber {
  private constructor(
    readonly programCode: string,
    readonly year: number,
    readonly sequence: number,
  ) {}

  static of(props: MinutesNumberProps): MinutesNumber {
    const programCode = props.programCode.trim();
    if (programCode.length === 0) {
      throw new InvalidMinutesDataError('El código del programa del acta es obligatorio.');
    }
    if (!Number.isInteger(props.year) || props.year < MIN_YEAR || props.year > MAX_YEAR) {
      throw new InvalidMinutesDataError(
        `El año del acta debe estar entre ${MIN_YEAR} y ${MAX_YEAR}.`,
      );
    }
    if (!Number.isInteger(props.sequence) || props.sequence < 1) {
      throw new InvalidMinutesDataError('El correlativo del acta debe ser un entero positivo.');
    }
    return new MinutesNumber(programCode, props.year, props.sequence);
  }

  /** Año del acta: el de la fecha de la sesión (la columna es `@db.Date`, se lee en UTC). */
  static yearOf(sessionDate: Date): number {
    return sessionDate.getUTCFullYear();
  }

  get value(): string {
    return `AM-${this.programCode}-${String(this.sequence).padStart(2, '0')}/${this.year}`;
  }
}
