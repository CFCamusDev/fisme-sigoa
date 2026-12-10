import { InvalidActionReportError } from '../errors/improvement-errors.js';

export const ACTION_REPORT_MAX_EVIDENCES = 5;

/** Evidencia del informe: enlace HTTPS con su descripción (HU-067, D2). */
export interface ActionReportEvidenceProps {
  readonly url: string;
  readonly description: string;
}

export interface ActionReportProps {
  readonly id: string;
  readonly actionId: string;
  readonly summary: string;
  readonly results: string;
  readonly evidences: readonly ActionReportEvidenceProps[];
  readonly createdBy: string;
  readonly createdAt: Date;
}

export interface RegisterActionReportInput {
  readonly id: string;
  readonly actionId: string;
  readonly summary: string;
  readonly results: string;
  readonly evidences: readonly ActionReportEvidenceProps[];
  readonly createdBy: string;
  readonly now: Date;
}

function requireText(value: string, label: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new InvalidActionReportError(`${label} es obligatorio.`);
  }
  return trimmed;
}

function requireHttpsUrl(value: string): string {
  const trimmed = requireText(value, 'El enlace de la evidencia');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new InvalidActionReportError('El enlace de la evidencia no es una dirección válida.');
  }
  if (parsed.protocol !== 'https:') {
    throw new InvalidActionReportError('El enlace de la evidencia debe usar https.');
  }
  return trimmed;
}

/**
 * Informe de una acción de mejora implementada (RF-067, RN-092). Exige de 1 a 5 evidencias. Es un
 * registro inmutable: no tiene métodos de modificación (RN-007, RS-070).
 */
export class ActionReport {
  private constructor(private readonly props: ActionReportProps) {}

  static register(input: RegisterActionReportInput): ActionReport {
    if (input.evidences.length === 0) {
      throw new InvalidActionReportError('Indica al menos una evidencia del informe.');
    }
    if (input.evidences.length > ACTION_REPORT_MAX_EVIDENCES) {
      throw new InvalidActionReportError(
        `El informe admite como máximo ${ACTION_REPORT_MAX_EVIDENCES} evidencias.`,
      );
    }
    return new ActionReport({
      id: input.id,
      actionId: input.actionId,
      summary: requireText(input.summary, 'El resumen'),
      results: requireText(input.results, 'Los resultados'),
      evidences: input.evidences.map((evidence) => ({
        url: requireHttpsUrl(evidence.url),
        description: requireText(evidence.description, 'La descripción de la evidencia'),
      })),
      createdBy: input.createdBy,
      createdAt: input.now,
    });
  }

  /** Reconstruye la entidad desde la persistencia sin revalidar. */
  static restore(props: ActionReportProps): ActionReport {
    return new ActionReport(props);
  }

  toProps(): ActionReportProps {
    return this.props;
  }

  get id(): string {
    return this.props.id;
  }
}
