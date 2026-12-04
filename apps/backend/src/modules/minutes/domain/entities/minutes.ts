import type { FrozenMinutesEvidenceMetadata } from '@sigoa/shared';
import { InvalidMinutesDataError } from '../errors/invalid-minutes-data-error.js';
import { MinutesCommitteeNotInForceError } from '../errors/minutes-committee-not-in-force-error.js';
import { MinutesNotDraftError } from '../errors/minutes-not-draft-error.js';
import { MinutesNotEditableError } from '../errors/minutes-not-editable-error.js';
import { MinutesNotInReviewError } from '../errors/minutes-not-in-review-error.js';
import { MinutesNotSignedError } from '../errors/minutes-not-signed-error.js';
import type { MinutesContent, MinutesSurveyResults } from '../policies/minutes-content.js';
import type { MinutesNumber } from '../value-objects/minutes-number.js';

export type MinutesStatus = 'DRAFT' | 'IN_REVIEW' | 'SIGNED' | 'VOIDED';

export type MinutesSignerPosition = 'PRESIDENT' | 'MEMBER';

export interface MinutesReviewSigner {
  readonly memberId: string;
  readonly fullName: string;
  readonly degree: string | null;
  readonly position: MinutesSignerPosition;
  readonly userId: string | null;
}

/** Snapshot inmutable de firmantes, resultados y evidencias congelado al enviar el acta a revisión (RF-044, RS-034, HU-093). */
export interface MinutesReviewSnapshot {
  readonly frozenAt: string;
  readonly committeeId: string;
  readonly signers: readonly MinutesReviewSigner[];
  readonly results: readonly MinutesSurveyResults[];
  readonly evidences?: readonly FrozenMinutesEvidenceMetadata[];
  readonly omittedEvidenceCount?: number;
}

/** Archivo PDF firmado, tal como lo guardó el almacén (el hash SHA-256 es de los bytes subidos). */
export interface MinutesSignedFile {
  readonly provider: string;
  readonly publicId: string;
  readonly url: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

/** Firma del acta (RF-045): quién la firmó, cuándo y el PDF firmado con su hash. */
export interface MinutesSignature {
  readonly signedAt: Date;
  readonly signedBy: string;
  readonly file: MinutesSignedFile;
}

export interface SignMinutesInput {
  readonly signedBy: string;
  readonly file: MinutesSignedFile;
}

export interface SubmitMinutesForReviewInput {
  readonly committeeId: string;
  readonly signers: readonly MinutesReviewSigner[];
  readonly evidences?: readonly FrozenMinutesEvidenceMetadata[];
  readonly omittedEvidenceCount?: number;
}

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
  readonly reviewSnapshot: MinutesReviewSnapshot | null;
  readonly returnComment: string | null;
  readonly signature: MinutesSignature | null;
  readonly correctedMinutesId: string | null;
  /** Motivo de la corrección (RF-046); solo lo tiene un acta que corrige a otra. */
  readonly correctionReason: string | null;
  /** Id de la corrección viva de esta acta; solo lectura, lo rellena el repositorio. */
  readonly replacedByMinutesId: string | null;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export const MAX_CORRECTION_REASON_LENGTH = 1000;

export interface CreateCorrectionInput {
  readonly id: string;
  readonly number: MinutesNumber;
  readonly reason: string;
  readonly createdBy: string;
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
      reviewSnapshot: null,
      returnComment: null,
      signature: null,
      correctedMinutesId: null,
      correctionReason: null,
      replacedByMinutesId: null,
      createdBy: input.createdBy,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
    });
  }

  /**
   * Crea el acta de corrección de un acta Firmada (RF-046, RN-061): un registro nuevo en Borrador que
   * referencia a la original con el motivo y copia su contenido. La original no se modifica (RS-003).
   */
  static createCorrection(original: Minutes, input: CreateCorrectionInput, now: Date): Minutes {
    if (original.props.status !== 'SIGNED') {
      throw new MinutesNotSignedError('corregir');
    }
    const reason = input.reason.trim();
    if (reason.length === 0 || reason.length > MAX_CORRECTION_REASON_LENGTH) {
      throw new InvalidMinutesDataError(
        `El motivo de la corrección es obligatorio y debe tener entre 1 y ${MAX_CORRECTION_REASON_LENGTH} caracteres.`,
      );
    }
    return new Minutes({
      id: input.id,
      sessionId: original.props.sessionId,
      programId: original.props.programId,
      year: input.number.year,
      sequence: input.number.sequence,
      number: input.number.value,
      status: 'DRAFT',
      templateVersionId: original.props.templateVersionId,
      content: structuredClone(original.props.content),
      reviewSnapshot: null,
      returnComment: null,
      signature: null,
      correctedMinutesId: original.props.id,
      correctionReason: reason,
      replacedByMinutesId: null,
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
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

  /**
   * Envía un acta en Borrador a revisión (RF-044, RS-034). Congela los resultados del acta y los
   * firmantes del Comité vigente en la fecha de la sesión, y limpia cualquier comentario de devolución previo.
   */
  submitForReview(input: SubmitMinutesForReviewInput, now: Date): Minutes {
    if (this.props.status !== 'DRAFT') {
      throw new MinutesNotDraftError();
    }
    if (input.signers.length === 0) {
      throw new MinutesCommitteeNotInForceError();
    }
    return new Minutes({
      ...this.props,
      status: 'IN_REVIEW',
      reviewSnapshot: {
        frozenAt: now.toISOString(),
        committeeId: input.committeeId,
        signers: input.signers.map((signer) => ({ ...signer })),
        results: structuredClone(this.props.content.results),
        evidences: (input.evidences ?? []).map((item) => ({ ...item })),
        omittedEvidenceCount: input.omittedEvidenceCount ?? 0,
      },
      returnComment: null,
      updatedAt: now,
    });
  }

  /**
   * Devuelve un acta En revisión a Borrador con un comentario obligatorio (RF-044, CA2).
   * Descarta el snapshot vigente (la auditoría conserva el historial); al reenviar se congela uno nuevo.
   */
  returnToDraft(comment: string, now: Date): Minutes {
    if (this.props.status !== 'IN_REVIEW') {
      throw new MinutesNotInReviewError();
    }
    const trimmed = comment.trim();
    if (trimmed.length === 0 || trimmed.length > 1000) {
      throw new InvalidMinutesDataError(
        'El comentario de devolución es obligatorio y debe tener entre 1 y 1000 caracteres.',
      );
    }
    return new Minutes({
      ...this.props,
      status: 'DRAFT',
      reviewSnapshot: null,
      returnComment: trimmed,
      updatedAt: now,
    });
  }

  /**
   * Firma un acta En revisión con el PDF firmado (RF-045, RS-026). Firmada es inmutable (RS-003): ninguna
   * otra operación del acta la acepta, porque todas exigen Borrador o En revisión.
   */
  sign(input: SignMinutesInput, now: Date): Minutes {
    if (this.props.status !== 'IN_REVIEW') {
      throw new MinutesNotInReviewError('firmar');
    }
    return new Minutes({
      ...this.props,
      status: 'SIGNED',
      signature: { signedAt: now, signedBy: input.signedBy, file: { ...input.file } },
      updatedAt: now,
    });
  }

  /**
   * Anula un acta Firmada cuando se firma su corrección (RF-046, CA2). Solo cambia el estado: contenido,
   * firma y snapshot de revisión quedan intactos (RS-003).
   */
  voidByCorrection(now: Date): Minutes {
    if (this.props.status !== 'SIGNED') {
      throw new MinutesNotSignedError('anular');
    }
    return new Minutes({ ...this.props, status: 'VOIDED', updatedAt: now });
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
  get reviewSnapshot(): MinutesReviewSnapshot | null {
    return this.props.reviewSnapshot;
  }
  get returnComment(): string | null {
    return this.props.returnComment;
  }
  get signature(): MinutesSignature | null {
    return this.props.signature;
  }
  get correctedMinutesId(): string | null {
    return this.props.correctedMinutesId;
  }
  get correctionReason(): string | null {
    return this.props.correctionReason;
  }
  get replacedByMinutesId(): string | null {
    return this.props.replacedByMinutesId;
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
