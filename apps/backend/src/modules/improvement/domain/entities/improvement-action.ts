import {
  ImprovementActionAlreadyStartedError,
  InvalidImprovementActionError,
} from '../errors/improvement-errors.js';
import {
  assertImprovementActionTransition,
  type ImprovementActionStatus,
} from '../policies/improvement-action-transitions.js';
import type { ImprovementActionCode } from '../value-objects/improvement-action-code.js';

export type { ImprovementActionStatus };

/** Origen de la acción (RN-090): una fila versionada de resultado de AG o un acta. Nunca se modifica (RN-007). */
export type ImprovementActionSource =
  | { readonly type: 'ATTRIBUTE_RESULT'; readonly attributeResultId: string }
  | { readonly type: 'MINUTES'; readonly minutesId: string };

export interface ImprovementActionProps {
  readonly id: string;
  readonly programId: string;
  readonly year: number;
  readonly sequence: number;
  readonly code: string;
  readonly source: ImprovementActionSource;
  readonly name: string;
  readonly description: string;
  readonly attributeIds: readonly string[];
  readonly objectiveIds: readonly string[];
  /** Fecha de plazo (solo fecha, UTC). */
  readonly deadline: Date;
  readonly resources: string;
  readonly goals: string;
  readonly responsibleMemberId: string;
  readonly status: ImprovementActionStatus;
  readonly planId: string | null;
  /** Fecha en que el responsable inició la ejecución (RF-066, CA1); nula antes de iniciar. */
  readonly startedAt: Date | null;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface RegisterImprovementActionInput {
  readonly id: string;
  readonly programId: string;
  readonly code: ImprovementActionCode;
  readonly source: ImprovementActionSource;
  readonly name: string;
  readonly description: string;
  readonly attributeIds: readonly string[];
  readonly objectiveIds: readonly string[];
  readonly deadline: Date;
  readonly resources: string;
  readonly goals: string;
  readonly responsibleMemberId: string;
  readonly createdBy: string;
  readonly now: Date;
}

function requireText(value: string, label: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw new InvalidImprovementActionError(`${label} es obligatorio.`);
  }
  return trimmed;
}

function requireDistinctIds(ids: readonly string[], singular: string, plural: string): string[] {
  const clean = ids.map((id) => id.trim()).filter((id) => id.length > 0);
  if (clean.length === 0) {
    throw new InvalidImprovementActionError(`Indica al menos ${singular}.`);
  }
  if (new Set(clean).size !== clean.length) {
    throw new InvalidImprovementActionError(`${plural} no pueden repetirse.`);
  }
  return clean;
}

function startOfUtcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

/**
 * Acción de mejora (RF-064). Nace «Identificada» con su código AM-EPIS-NN/AAAA (RN-091), vinculada a
 * uno o más AG y OE (RN-090). Los límites de longitud los valida el esquema compartido en la frontera.
 */
export class ImprovementAction {
  private constructor(private readonly props: ImprovementActionProps) {}

  static register(input: RegisterImprovementActionInput): ImprovementAction {
    const source: ImprovementActionSource =
      input.source.type === 'ATTRIBUTE_RESULT'
        ? {
            type: 'ATTRIBUTE_RESULT',
            attributeResultId: requireText(
              input.source.attributeResultId,
              'El resultado de origen',
            ),
          }
        : { type: 'MINUTES', minutesId: requireText(input.source.minutesId, 'El acta de origen') };

    if (startOfUtcDay(input.deadline) < startOfUtcDay(input.now)) {
      throw new InvalidImprovementActionError('El plazo no puede ser anterior a la fecha de hoy.');
    }

    return new ImprovementAction({
      id: input.id,
      programId: input.programId,
      year: input.code.year,
      sequence: input.code.sequence,
      code: input.code.value,
      source,
      name: requireText(input.name, 'El nombre'),
      description: requireText(input.description, 'La descripción'),
      attributeIds: requireDistinctIds(
        input.attributeIds,
        'un Atributo del Graduado',
        'Los Atributos del Graduado',
      ),
      objectiveIds: requireDistinctIds(
        input.objectiveIds,
        'un Objetivo Educacional',
        'Los Objetivos Educacionales',
      ),
      deadline: input.deadline,
      resources: requireText(input.resources, 'Los recursos'),
      goals: requireText(input.goals, 'Las metas'),
      responsibleMemberId: requireText(input.responsibleMemberId, 'El responsable'),
      status: 'IDENTIFIED',
      planId: null,
      startedAt: null,
      createdBy: input.createdBy,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  /** Reconstruye la entidad desde la persistencia sin revalidar (ya fue validada al registrarse). */
  static restore(props: ImprovementActionProps): ImprovementAction {
    return new ImprovementAction(props);
  }

  /**
   * Pasa la acción de Aprobada a En ejecución y registra la fecha de inicio (RF-066, CA1).
   * Una acción que ya está En ejecución se rechaza con un error propio (política ante reinicio).
   */
  start(input: { readonly now: Date }): ImprovementAction {
    if (this.props.status === 'IN_PROGRESS') {
      throw new ImprovementActionAlreadyStartedError();
    }
    assertImprovementActionTransition(this.props.status, 'IN_PROGRESS');
    return new ImprovementAction({
      ...this.props,
      status: 'IN_PROGRESS',
      startedAt: input.now,
      updatedAt: input.now,
    });
  }

  /** Pasa la acción de En ejecución a Implementada al registrarse su informe (RF-067, CA1). */
  markImplemented(input: { readonly now: Date }): ImprovementAction {
    assertImprovementActionTransition(this.props.status, 'IMPLEMENTED');
    return new ImprovementAction({ ...this.props, status: 'IMPLEMENTED', updatedAt: input.now });
  }

  /** Pasa la acción de Implementada a Evaluada al registrarse la evaluación del impacto (RF-067, CA2). */
  markEvaluated(input: { readonly now: Date }): ImprovementAction {
    assertImprovementActionTransition(this.props.status, 'EVALUATED');
    return new ImprovementAction({ ...this.props, status: 'EVALUATED', updatedAt: input.now });
  }

  toProps(): ImprovementActionProps {
    return this.props;
  }

  get id(): string {
    return this.props.id;
  }

  get code(): string {
    return this.props.code;
  }

  get status(): ImprovementActionStatus {
    return this.props.status;
  }

  get planId(): string | null {
    return this.props.planId;
  }
}
