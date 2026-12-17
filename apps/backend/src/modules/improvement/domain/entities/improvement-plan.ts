import {
  ImprovementPlanResolutionNotEligibleError,
  InvalidImprovementPlanError,
} from '../errors/improvement-errors.js';
import {
  assertImprovementPlanTransition,
  type ImprovementPlanStatus,
} from '../policies/improvement-plan-transitions.js';

export const IMPROVEMENT_PLAN_MIN_YEAR = 2000;
export const IMPROVEMENT_PLAN_MAX_YEAR = 2100;

export interface ImprovementPlanProps {
  readonly id: string;
  readonly programId: string;
  readonly year: number;
  readonly status: ImprovementPlanStatus;
  readonly resolutionId: string | null;
  readonly submittedAt: Date | null;
  readonly approvedAt: Date | null;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly actionIds: readonly string[];
}

export interface CreateImprovementPlanInput {
  readonly id: string;
  readonly programId: string;
  readonly year: number;
  readonly actionIds: readonly string[];
  readonly createdBy: string;
  readonly now: Date;
}

function validateYear(year: number): number {
  if (
    !Number.isInteger(year) ||
    year < IMPROVEMENT_PLAN_MIN_YEAR ||
    year > IMPROVEMENT_PLAN_MAX_YEAR
  ) {
    throw new InvalidImprovementPlanError(
      `El año del plan debe ser un entero entre ${IMPROVEMENT_PLAN_MIN_YEAR} y ${IMPROVEMENT_PLAN_MAX_YEAR}.`,
    );
  }
  return year;
}

function validateActionIds(actionIds: readonly string[]): string[] {
  const clean = actionIds.map((id) => id.trim()).filter((id) => id.length > 0);
  if (clean.length === 0) {
    throw new InvalidImprovementPlanError('Indica al menos una acción de mejora para el plan.');
  }
  if (new Set(clean).size !== clean.length) {
    throw new InvalidImprovementPlanError('Las acciones de mejora del plan no pueden repetirse.');
  }
  return clean;
}

/**
 * Plan de mejora anual (RF-065, RN-093). Nace en Borrador agrupando acciones Identificadas de un
 * programa y año (XXX-I y XXX-II), pasa a En aprobación con una resolución y queda Aprobado al
 * aprobarse dicha resolución.
 */
export class ImprovementPlan {
  private constructor(private readonly props: ImprovementPlanProps) {}

  static create(input: CreateImprovementPlanInput): ImprovementPlan {
    return new ImprovementPlan({
      id: input.id,
      programId: input.programId,
      year: validateYear(input.year),
      status: 'DRAFT',
      resolutionId: null,
      submittedAt: null,
      approvedAt: null,
      createdBy: input.createdBy,
      createdAt: input.now,
      updatedAt: input.now,
      actionIds: validateActionIds(input.actionIds),
    });
  }

  /** Reconstruye la entidad desde la persistencia sin revalidar invariantes de creación. */
  static restore(props: ImprovementPlanProps): ImprovementPlan {
    return new ImprovementPlan({
      ...props,
      actionIds: [...props.actionIds],
    });
  }

  submitForApproval(input: { readonly resolutionId: string; readonly now: Date }): ImprovementPlan {
    assertImprovementPlanTransition(this.props.status, 'PENDING_APPROVAL');
    const resolutionId = input.resolutionId.trim();
    if (resolutionId.length === 0) {
      throw new ImprovementPlanResolutionNotEligibleError(
        'La resolución es obligatoria para enviar el plan a aprobación.',
      );
    }
    return new ImprovementPlan({
      ...this.props,
      status: 'PENDING_APPROVAL',
      resolutionId,
      submittedAt: input.now,
      updatedAt: input.now,
    });
  }

  approve(input: { readonly now: Date }): ImprovementPlan {
    assertImprovementPlanTransition(this.props.status, 'APPROVED');
    if (this.props.resolutionId === null) {
      throw new ImprovementPlanResolutionNotEligibleError(
        'No se puede aprobar un plan de mejora sin resolución vinculada.',
      );
    }
    return new ImprovementPlan({
      ...this.props,
      status: 'APPROVED',
      approvedAt: input.now,
      updatedAt: input.now,
    });
  }

  /** Pasa el plan de Aprobado a En seguimiento al iniciarse su primera acción (LS 5.12, HU-066). */
  startFollowUp(input: { readonly now: Date }): ImprovementPlan {
    assertImprovementPlanTransition(this.props.status, 'IN_FOLLOW_UP');
    return new ImprovementPlan({
      ...this.props,
      status: 'IN_FOLLOW_UP',
      updatedAt: input.now,
    });
  }

  /** Cierra el plan de En seguimiento a Cerrado (LS 5.12, HU-096). */
  close(input: { readonly now: Date }): ImprovementPlan {
    assertImprovementPlanTransition(this.props.status, 'CLOSED');
    return new ImprovementPlan({
      ...this.props,
      status: 'CLOSED',
      updatedAt: input.now,
    });
  }

  snapshot(): ImprovementPlanProps {
    return {
      ...this.props,
      actionIds: [...this.props.actionIds],
    };
  }

  get id(): string {
    return this.props.id;
  }

  get status(): ImprovementPlanStatus {
    return this.props.status;
  }
}
