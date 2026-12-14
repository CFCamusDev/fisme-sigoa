import type {
  ImprovementActionProps,
  ImprovementActionStatus,
} from '../entities/improvement-action.js';
import type { ImprovementPlan, ImprovementPlanProps } from '../entities/improvement-plan.js';
import type { ImprovementPlanStatus } from '../policies/improvement-plan-transitions.js';

export interface ImprovementActionPlanCandidate {
  readonly id: string;
  readonly programId: string;
  readonly status: ImprovementActionStatus;
  readonly planId: string | null;
}

export interface ListImprovementPlansFilter {
  readonly page: number;
  readonly pageSize: number;
  readonly year?: number | undefined;
  readonly status?: ImprovementPlanStatus | undefined;
}

export interface ImprovementPlanListItem {
  readonly plan: ImprovementPlanProps;
  readonly actionCount: number;
}

export interface ImprovementPlanPage {
  readonly items: readonly ImprovementPlanListItem[];
  readonly total: number;
}

export interface ImprovementPlanDetail {
  readonly plan: ImprovementPlanProps;
  readonly actions: readonly ImprovementActionProps[];
}

export interface ImprovementPlanRepository {
  /** Lee las acciones indicadas para validar su programa y disponibilidad antes de crear el plan. */
  findActionCandidates(
    actionIds: readonly string[],
  ): Promise<readonly ImprovementActionPlanCandidate[]>;

  /**
   * Crea el plan y vincula las acciones en la misma transacción mediante actualización condicional
   * (`planId IS NULL AND status = 'IDENTIFIED'`), verificando que todas las filas se actualizaron.
   */
  createAndLinkActions(plan: ImprovementPlan): Promise<void>;

  /** Bloquea la fila del plan con `FOR UPDATE` dentro de una transacción. */
  findByIdForUpdate(id: string): Promise<ImprovementPlan | null>;

  /** Bloquea la fila del plan asociado a la resolución con `FOR UPDATE` dentro de una transacción. */
  findByResolutionIdForUpdate(resolutionId: string): Promise<ImprovementPlan | null>;

  /**
   * Transiciona el plan de `DRAFT` a `PENDING_APPROVAL` fijando `resolutionId` de forma condicional.
   * Devuelve `false` si otra ejecución cambió el estado antes.
   */
  submitForApproval(plan: ImprovementPlan): Promise<boolean>;

  /**
   * Transiciona el plan de `PENDING_APPROVAL` a `APPROVED` de forma condicional y aprueba todas sus
   * acciones vinculadas en `IDENTIFIED`. Devuelve `false` si otra ejecución cambió el estado antes.
   */
  approvePlanAndActions(plan: ImprovementPlan): Promise<boolean>;

  /**
   * Transiciona el plan de `APPROVED` a `IN_FOLLOW_UP` de forma condicional (HU-066, LS 5.12).
   * Devuelve `false` si otra ejecución ya lo hizo; no es un error.
   */
  markFollowUpStarted(plan: ImprovementPlan): Promise<boolean>;

  /** Lee los estados actuales de las acciones del plan dentro de la transacción de cierre. */
  listActionStatuses(planId: string): Promise<readonly ImprovementActionStatus[]>;

  /**
   * Transiciona el plan de `IN_FOLLOW_UP` a `CLOSED` de forma condicional (LS 5.12, HU-096).
   * Devuelve `false` si otra ejecución cambió el estado antes.
   */
  closeFollowUp(plan: ImprovementPlan): Promise<boolean>;

  list(filter: ListImprovementPlansFilter): Promise<ImprovementPlanPage>;

  findDetailById(id: string): Promise<ImprovementPlanDetail | null>;
}
