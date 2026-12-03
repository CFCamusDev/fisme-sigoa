import { InvalidMinutesDataError } from '../errors/invalid-minutes-data-error.js';

export type MinutesContributionKind = 'OE' | 'AG' | 'OPEN_QUESTION';

export const MAX_CONTRIBUTION_HEADING_LENGTH = 500;
export const MAX_CONTRIBUTION_TEXT_LENGTH = 20_000;

export interface MinutesContributionProps {
  readonly id: string;
  readonly minutesId: string;
  readonly kind: MinutesContributionKind;
  /** Código del OE o AG; `null` en un aporte de pregunta abierta. */
  readonly code: string | null;
  readonly heading: string;
  readonly text: string;
  readonly order: number;
  readonly createdBy: string;
  readonly createdAt: Date;
}

/** Aporte de la sección V del acta (Anexo 2). */
export class MinutesContribution {
  private constructor(private readonly props: MinutesContributionProps) {}

  static create(props: MinutesContributionProps): MinutesContribution {
    const heading = props.heading.trim();
    if (heading.length === 0 || heading.length > MAX_CONTRIBUTION_HEADING_LENGTH) {
      throw new InvalidMinutesDataError(
        `El título del aporte debe tener entre 1 y ${MAX_CONTRIBUTION_HEADING_LENGTH} caracteres.`,
      );
    }
    if (props.text.length > MAX_CONTRIBUTION_TEXT_LENGTH) {
      throw new InvalidMinutesDataError(
        `El texto del aporte no puede superar los ${MAX_CONTRIBUTION_TEXT_LENGTH} caracteres.`,
      );
    }
    if (!Number.isInteger(props.order) || props.order < 1) {
      throw new InvalidMinutesDataError('El orden del aporte debe ser un entero positivo.');
    }
    return new MinutesContribution({ ...props, heading });
  }

  static restore(props: MinutesContributionProps): MinutesContribution {
    return new MinutesContribution(props);
  }

  get id(): string {
    return this.props.id;
  }
  get minutesId(): string {
    return this.props.minutesId;
  }
  get kind(): MinutesContributionKind {
    return this.props.kind;
  }
  get code(): string | null {
    return this.props.code;
  }
  get heading(): string {
    return this.props.heading;
  }
  get text(): string {
    return this.props.text;
  }
  get order(): number {
    return this.props.order;
  }
  get createdBy(): string {
    return this.props.createdBy;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }
}
