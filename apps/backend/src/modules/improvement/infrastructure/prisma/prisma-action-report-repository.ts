import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { ActionReport, ActionReportProps } from '../../domain/entities/action-report.js';
import type { ActionReportRepository } from '../../domain/ports/action-report-repository.js';

export class PrismaActionReportRepository implements ActionReportRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async create(report: ActionReport): Promise<void> {
    const props = report.toProps();
    await this.dbProvider.get().actionReport.create({
      data: {
        id: props.id,
        actionId: props.actionId,
        summary: props.summary,
        results: props.results,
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

  async findByAction(actionId: string): Promise<ActionReportProps | null> {
    const row = await this.dbProvider.get().actionReport.findUnique({
      where: { actionId },
      include: { evidences: { orderBy: { id: 'asc' } } },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      actionId: row.actionId,
      summary: row.summary,
      results: row.results,
      evidences: row.evidences.map((evidence) => ({
        url: evidence.url,
        description: evidence.description,
      })),
      createdBy: row.createdBy,
      createdAt: row.createdAt,
    };
  }
}
