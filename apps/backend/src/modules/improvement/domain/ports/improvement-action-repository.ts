import type {
  ImprovementAction,
  ImprovementActionProps,
  ImprovementActionStatus,
} from '../entities/improvement-action.js';

export interface ListImprovementActionsFilter {
  readonly page: number;
  readonly pageSize: number;
  readonly status?: ImprovementActionStatus | undefined;
  readonly attributeResultId?: string | undefined;
  readonly withoutPlan?: boolean | undefined;
}

export interface ImprovementActionPage {
  readonly items: readonly ImprovementActionProps[];
  readonly total: number;
}

export interface ImprovementActionRepository {
  /**
   * Asigna el siguiente correlativo del programa y año (RN-091). Debe invocarse dentro de la misma
   * transacción que `create`: si esta revierte, el correlativo no se consume.
   */
  allocateSequence(programId: string, year: number): Promise<number>;

  create(action: ImprovementAction): Promise<void>;

  /** Lee la acción sin bloquearla (consulta, HU-066). */
  findById(id: string): Promise<ImprovementAction | null>;

  /** Bloquea la fila de la acción con `FOR UPDATE` dentro de una transacción (HU-066). */
  findByIdForUpdate(id: string): Promise<ImprovementAction | null>;

  /** Bloquea la fila de la acción con `FOR SHARE` dentro de una transacción (HU-066). */
  findByIdForShare(id: string): Promise<ImprovementAction | null>;

  /**
   * Pasa la acción de `APPROVED` a `IN_PROGRESS` con actualización condicional y fija `startedAt`.
   * Devuelve `false` si otra ejecución cambió el estado antes (RF-066, CA1).
   */
  markStarted(action: ImprovementAction): Promise<boolean>;

  /**
   * Pasa la acción de `IN_PROGRESS` a `IMPLEMENTED` con actualización condicional. Devuelve `false`
   * si otra ejecución cambió el estado antes (RF-067, CA1).
   */
  markImplemented(action: ImprovementAction): Promise<boolean>;

  /**
   * Pasa la acción de `IMPLEMENTED` a `EVALUATED` con actualización condicional. Devuelve `false`
   * si otra ejecución cambió el estado antes (RF-067, CA2).
   */
  markEvaluated(action: ImprovementAction): Promise<boolean>;

  /** Más recientes primero (año y correlativo descendentes). */
  list(filter: ListImprovementActionsFilter): Promise<ImprovementActionPage>;
}
