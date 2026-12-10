import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  ActionFollowUp,
  ActionFollowUpProps,
} from '../../domain/entities/action-follow-up.js';
import type { ActionFollowUpRepository } from '../../domain/ports/action-follow-up-repository.js';

export class PrismaActionFollowUpRepository implements ActionFollowUpRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async create(followUp: ActionFollowUp): Promise<void> {
    const props = followUp.toProps();
    await this.dbProvider.get().actionFollowUp.create({
      data: {
        id: props.id,
        actionId: props.actionId,
        progressPercent: props.progressPercent,
        comment: props.comment,
        createdBy: props.createdBy,
        createdAt: props.createdAt,
        evidences: {
          create: props.evidences.map((evidence) => ({
            url: evidence.url,
            description: evidence.description,
          })),
        },
      },
    });
  }

  async listByAction(actionId: string): Promise<readonly ActionFollowUpProps[]> {
    const rows = await this.dbProvider.get().actionFollowUp.findMany({
      where: { actionId },
      include: { evidences: { orderBy: { id: 'asc' } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map((row) => ({
      id: row.id,
      actionId: row.actionId,
      progressPercent: row.progressPercent,
      comment: row.comment,
      evidences: row.evidences.map((evidence) => ({
        url: evidence.url,
        description: evidence.description,
      })),
      createdBy: row.createdBy,
      createdAt: row.createdAt,
    }));
  }
}
