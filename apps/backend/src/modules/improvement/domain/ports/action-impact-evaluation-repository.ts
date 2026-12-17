import type {
  ActionImpactEvaluation,
  ActionImpactEvaluationProps,
} from '../entities/action-impact-evaluation.js';

export interface ActionImpactEvaluationRepository {
  /** Inserta la evaluación. Solo existe `create`: la evaluación es inmutable. */
  create(evaluation: ActionImpactEvaluation): Promise<void>;

  findByAction(actionId: string): Promise<ActionImpactEvaluationProps | null>;
}
