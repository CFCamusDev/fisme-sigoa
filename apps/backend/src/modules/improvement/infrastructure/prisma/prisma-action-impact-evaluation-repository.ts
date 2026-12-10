import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  ActionImpactEvaluation,
  ActionImpactEvaluationProps,
} from '../../domain/entities/action-impact-evaluation.js';
import type { ActionImpactEvaluationRepository } from '../../domain/ports/action-impact-evaluation-repository.js';

export class PrismaActionImpactEvaluationRepository implements ActionImpactEvaluationRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async create(evaluation: ActionImpactEvaluation): Promise<void> {
    const props = evaluation.toProps();
    await this.dbProvider.get().actionImpactEvaluation.create({
      data: {
        id: props.id,
        actionId: props.actionId,
        assessment: props.assessment,
        createdBy: props.createdBy,
        createdAt: props.createdAt,
      },
    });
  }

  async findByAction(actionId: string): Promise<ActionImpactEvaluationProps | null> {
    const row = await this.dbProvider
      .get()
      .actionImpactEvaluation.findUnique({ where: { actionId } });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      actionId: row.actionId,
      assessment: row.assessment,
      createdBy: row.createdBy,
      createdAt: row.createdAt,
    };
  }
}
