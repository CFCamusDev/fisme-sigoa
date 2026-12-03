import { MinutesNotEditableError } from '../errors/minutes-not-editable-error.js';
import type { MinutesContent } from '../policies/minutes-content.js';
import type { MinutesNumber } from '../value-objects/minutes-number.js';

export type MinutesStatus = 'DRAFT' | 'IN_REVIEW' | 'SIGNED' | 'VOIDED';

export interface MinutesProps {
  readonly id: string;
  readonly sessionId: string;
  readonly programId: string;
  readonly year: number;
  readonly sequence: number;
  readonly number: string;
  readonly status: MinutesStatus;
  readonly templateVersionId: string;
  readonly content: MinutesContent;
  readonly correctedMinutesId: string | null;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateDraftMinutesInput {
  readonly id: string;
  readonly sessionId: string;
  readonly programId: string;
  readonly number: MinutesNumber;
  readonly templateVersionId: string;
  readonly content: MinutesContent;
  readonly createdBy: string;
  readonly createdAt: Date;
}

/** Acta de una sesión (Anexo 2). Nace en Borrador (RF-042); las demás transiciones llegan en HUs posteriores. */
export class Minutes {
  private constructor(private readonly props: MinutesProps) {}

  static createDraft(input: CreateDraftMinutesInput): Minutes {
    return new Minutes({
      id: input.id,
      sessionId: input.sessionId,
      programId: input.programId,
      year: input.number.year,
      sequence: input.number.sequence,
      number: input.number.value,
      status: 'DRAFT',
      templateVersionId: input.templateVersionId,
      content: input.content,
      correctedMinutesId: null,
      createdBy: input.createdBy,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
    });
  }

  static restore(props: MinutesProps): Minutes {
    return new Minutes(props);
  }

  /**
   * Reemplaza la agenda (renumerada 1..n) de un acta en Borrador (RF-043). Es la única parte del
   * contenido que se edita a mano: `general`, `attendees` y `results` se conservan tal cual (CA2).
   */
  withAgenda(items: readonly string[], updatedAt: Date): Minutes {
    if (this.props.status !== 'DRAFT') {
      throw new MinutesNotEditableError();
    }
    return new Minutes({
      ...this.props,
      content: {
        ...this.props.content,
        agenda: items.map((item, index) => ({ number: index + 1, item })),
      },
      updatedAt,
    });
  }

  get id(): string {
    return this.props.id;
  }
  get sessionId(): string {
    return this.props.sessionId;
  }
  get programId(): string {
    return this.props.programId;
  }
  get year(): number {
    return this.props.year;
  }
  get sequence(): number {
    return this.props.sequence;
  }
  get number(): string {
    return this.props.number;
  }
  get status(): MinutesStatus {
    return this.props.status;
  }
  get templateVersionId(): string {
    return this.props.templateVersionId;
  }
  get content(): MinutesContent {
    return this.props.content;
  }
  get correctedMinutesId(): string | null {
    return this.props.correctedMinutesId;
  }
  get createdBy(): string {
    return this.props.createdBy;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }
  get updatedAt(): Date {
    return this.props.updatedAt;
  }
}
