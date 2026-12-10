import { InvalidActionFollowUpError } from '../errors/improvement-errors.js';

export const ACTION_FOLLOW_UP_MAX_EVIDENCES = 5;

/** Evidencia del seguimiento: enlace HTTPS con su descripción (HU-066, D3). */
export interface ActionFollowUpEvidenceProps {
  readonly url: string;
  readonly description: string;
}

export interface ActionFollowUpProps {
  readonly id: string;
  readonly actionId: string;
  readonly progressPercent: number;
  readonly comment: string;
  readonly evidences: readonly ActionFollowUpEvidenceProps[];
  readonly createdBy: string;
  readonly createdAt: Date;
}

export interface RegisterActionFollowUpInput {
  readonly id: string;
  readonly actionId: string;
  readonly progressPercent: number;
  readonly comment: string;
  readonly evidences: readonly ActionFollowUpEvidenceProps[];
  readonly createdBy: string;
  readonly now: Date;
}

function requireText(value: string, label: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new InvalidActionFollowUpError(`${label} es obligatorio.`);
  }
  return trimmed;
}

function requireHttpsUrl(value: string): string {
  const trimmed = requireText(value, 'El enlace de la evidencia');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new InvalidActionFollowUpError('El enlace de la evidencia no es una dirección válida.');
  }
  if (parsed.protocol !== 'https:') {
    throw new InvalidActionFollowUpError('El enlace de la evidencia debe usar https.');
  }
  return trimmed;
}

/**
 * Seguimiento de una acción de mejora En ejecución (RF-066). Es un registro inmutable: no tiene
 * métodos de modificación; un error se corrige con otro seguimiento (RN-007, RS-070).
 */
export class ActionFollowUp {
  private constructor(private readonly props: ActionFollowUpProps) {}

  static register(input: RegisterActionFollowUpInput): ActionFollowUp {
    if (
      !Number.isInteger(input.progressPercent) ||
      input.progressPercent < 0 ||
      input.progressPercent > 100
    ) {
      throw new InvalidActionFollowUpError('El avance debe ser un entero entre 0 y 100.');
    }
    if (input.evidences.length === 0) {
      throw new InvalidActionFollowUpError('Indica al menos una evidencia del seguimiento.');
    }
    if (input.evidences.length > ACTION_FOLLOW_UP_MAX_EVIDENCES) {
      throw new InvalidActionFollowUpError(
        `El seguimiento admite como máximo ${ACTION_FOLLOW_UP_MAX_EVIDENCES} evidencias.`,
      );
    }
    return new ActionFollowUp({
      id: input.id,
      actionId: input.actionId,
      progressPercent: input.progressPercent,
      comment: requireText(input.comment, 'El comentario'),
      evidences: input.evidences.map((evidence) => ({
        url: requireHttpsUrl(evidence.url),
        description: requireText(evidence.description, 'La descripción de la evidencia'),
      })),
      createdBy: input.createdBy,
      createdAt: input.now,
    });
  }

  /** Reconstruye la entidad desde la persistencia sin revalidar. */
  static restore(props: ActionFollowUpProps): ActionFollowUp {
    return new ActionFollowUp(props);
  }

  toProps(): ActionFollowUpProps {
    return this.props;
  }

  get id(): string {
    return this.props.id;
  }
}
