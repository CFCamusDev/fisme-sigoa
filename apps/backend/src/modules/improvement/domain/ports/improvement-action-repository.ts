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

  /** Más recientes primero (año y correlativo descendentes). */
  list(filter: ListImprovementActionsFilter): Promise<ImprovementActionPage>;
}
