import { InvalidActionImpactEvaluationError } from '../errors/improvement-errors.js';

export interface ActionImpactEvaluationProps {
  readonly id: string;
  readonly actionId: string;
  readonly assessment: string;
  readonly createdBy: string;
  readonly createdAt: Date;
}

export interface RegisterActionImpactEvaluationInput {
  readonly id: string;
  readonly actionId: string;
  readonly assessment: string;
  readonly createdBy: string;
  readonly now: Date;
}

/**
 * Evaluación del impacto de una acción Implementada, registrada por el Comité (RF-067). Registro
 * inmutable (RN-007, RS-070).
 */
export class ActionImpactEvaluation {
  private constructor(private readonly props: ActionImpactEvaluationProps) {}

  static register(input: RegisterActionImpactEvaluationInput): ActionImpactEvaluation {
    const assessment = input.assessment.trim();
    if (assessment.length === 0) {
      throw new InvalidActionImpactEvaluationError('La valoración del impacto es obligatoria.');
    }
    return new ActionImpactEvaluation({
      id: input.id,
      actionId: input.actionId,
      assessment,
      createdBy: input.createdBy,
      createdAt: input.now,
    });
  }

  /** Reconstruye la entidad desde la persistencia sin revalidar. */
  static restore(props: ActionImpactEvaluationProps): ActionImpactEvaluation {
    return new ActionImpactEvaluation(props);
  }

  toProps(): ActionImpactEvaluationProps {
    return this.props;
  }

  get id(): string {
    return this.props.id;
  }
}
