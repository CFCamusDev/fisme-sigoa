import { InvalidImprovementActionError } from '../errors/improvement-errors.js';

const MIN_YEAR = 1900;
const MAX_YEAR = 2200;

export interface ImprovementActionCodeProps {
  readonly programCode: string;
  readonly year: number;
  readonly sequence: number;
}

/**
 * Código de la acción de mejora (RN-091), p. ej. `AM-EPIS-01/2027`: correlativo por programa y año.
 * El correlativo lo asigna la persistencia; este objeto solo valida y da formato.
 */
export class ImprovementActionCode {
  private constructor(
    readonly programCode: string,
    readonly year: number,
    readonly sequence: number,
  ) {}

  static of(props: ImprovementActionCodeProps): ImprovementActionCode {
    const programCode = props.programCode.trim();
    if (programCode.length === 0) {
      throw new InvalidImprovementActionError(
        'El código del programa de la acción de mejora es obligatorio.',
      );
    }
    if (!Number.isInteger(props.year) || props.year < MIN_YEAR || props.year > MAX_YEAR) {
      throw new InvalidImprovementActionError(
        `El año de la acción de mejora debe estar entre ${MIN_YEAR} y ${MAX_YEAR}.`,
      );
    }
    if (!Number.isInteger(props.sequence) || props.sequence < 1) {
      throw new InvalidImprovementActionError(
        'El correlativo de la acción de mejora debe ser un entero positivo.',
      );
    }
    return new ImprovementActionCode(programCode, props.year, props.sequence);
  }

  /** Año del código: el de la fecha de registro (UTC). */
  static yearOf(registeredAt: Date): number {
    return registeredAt.getUTCFullYear();
  }

  get value(): string {
    return `AM-${this.programCode}-${String(this.sequence).padStart(2, '0')}/${this.year}`;
  }
}
