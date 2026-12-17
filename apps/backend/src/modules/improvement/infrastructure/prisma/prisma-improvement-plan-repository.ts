import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  ImprovementActionProps,
  ImprovementActionStatus,
} from '../../domain/entities/improvement-action.js';
import {
  ImprovementPlan,
  type ImprovementPlanProps,
} from '../../domain/entities/improvement-plan.js';
import {
  ImprovementPlanActionsUnavailableError,
  ImprovementPlanAlreadyExistsError,
  ImprovementPlanResolutionNotEligibleError,
} from '../../domain/errors/improvement-errors.js';
import type { ImprovementPlanStatus } from '../../domain/policies/improvement-plan-transitions.js';
import type {
  ImprovementActionPlanCandidate,
  ImprovementPlanDetail,
  ImprovementPlanPage,
  ImprovementPlanRepository,
  ListImprovementPlansFilter,
} from '../../domain/ports/improvement-plan-repository.js';

interface ImprovementPlanRow {
  id: string;
  programId: string;
  year: number;
  status: ImprovementPlanStatus;
  resolutionId: string | null;
  submittedAt: Date | null;
  approvedAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

interface ImprovementActionDetailRow {
  id: string;
  programId: string;
  year: number;
  sequence: number;
  code: string;
  sourceType: 'ATTRIBUTE_RESULT' | 'MINUTES';
  attributeResultId: string | null;
  minutesId: string | null;
  name: string;
  description: string;
  deadline: Date;
  resources: string;
  goals: string;
  responsibleMemberId: string;
  status: ImprovementActionStatus;
  planId: string | null;
  startedAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  attributes: { attributeId: string }[];
  objectives: { objectiveId: string }[];
}

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2002';
}

function uniqueViolationText(error: unknown): string {
  const { meta, message } = error as { meta?: unknown; message?: string };
  return `${JSON.stringify(meta ?? {})} ${message ?? ''}`;
}

function toPlanProps(row: ImprovementPlanRow, actionIds: readonly string[]): ImprovementPlanProps {
  return {
    id: row.id,
    programId: row.programId,
    year: row.year,
    status: row.status,
    resolutionId: row.resolutionId,
    submittedAt: row.submittedAt,
    approvedAt: row.approvedAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    actionIds,
  };
}

function toActionProps(row: ImprovementActionDetailRow): ImprovementActionProps {
  if (row.sourceType === 'ATTRIBUTE_RESULT' && row.attributeResultId === null) {
    throw new Error(`La acción ${row.id} no tiene resultado de origen.`);
  }
  if (row.sourceType === 'MINUTES' && row.minutesId === null) {
    throw new Error(`La acción ${row.id} no tiene acta de origen.`);
  }
  return {
    id: row.id,
    programId: row.programId,
    year: row.year,
    sequence: row.sequence,
    code: row.code,
    source:
      row.sourceType === 'ATTRIBUTE_RESULT'
        ? { type: 'ATTRIBUTE_RESULT', attributeResultId: row.attributeResultId as string }
        : { type: 'MINUTES', minutesId: row.minutesId as string },
    name: row.name,
    description: row.description,
    attributeIds: row.attributes.map((item) => item.attributeId),
    objectiveIds: row.objectives.map((item) => item.objectiveId),
    deadline: row.deadline,
    resources: row.resources,
    goals: row.goals,
    responsibleMemberId: row.responsibleMemberId,
    status: row.status,
    planId: row.planId,
    startedAt: row.startedAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class PrismaImprovementPlanRepository implements ImprovementPlanRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async findActionCandidates(
    actionIds: readonly string[],
  ): Promise<readonly ImprovementActionPlanCandidate[]> {
    const rows = await this.dbProvider.get().improvementAction.findMany({
      where: { id: { in: [...actionIds] } },
      select: { id: true, programId: true, status: true, planId: true },
    });
    return rows;
  }

  async createAndLinkActions(plan: ImprovementPlan): Promise<void> {
    const props = plan.snapshot();
    const client = this.dbProvider.get();

    try {
      await client.improvementPlan.create({
        data: {
          id: props.id,
          programId: props.programId,
          year: props.year,
          status: props.status,
          resolutionId: props.resolutionId,
          submittedAt: props.submittedAt,
          approvedAt: props.approvedAt,
          createdBy: props.createdBy,
          createdAt: props.createdAt,
          updatedAt: props.updatedAt,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ImprovementPlanAlreadyExistsError(props.year);
      }
      throw error;
    }

    const updated = await client.improvementAction.updateMany({
      where: {
        id: { in: [...props.actionIds] },
        programId: props.programId,
        status: 'IDENTIFIED',
        planId: null,
      },
      data: { planId: props.id },
    });

    if (updated.count !== props.actionIds.length) {
      throw new ImprovementPlanActionsUnavailableError();
    }
  }

  async findByIdForUpdate(id: string): Promise<ImprovementPlan | null> {
    const client = this.dbProvider.get();
    const rows = await client.$queryRaw<ImprovementPlanRow[]>`
      SELECT
        "id",
        "programId",
        "year",
        "status"::text AS "status",
        "resolutionId",
        "submittedAt",
        "approvedAt",
        "createdBy",
        "createdAt",
        "updatedAt"
      FROM "improvement_plans"
      WHERE "id" = ${id}
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) return null;

    const actions = await client.improvementAction.findMany({
      where: { planId: row.id },
      select: { id: true },
      orderBy: [{ year: 'asc' }, { sequence: 'asc' }],
    });

    return ImprovementPlan.restore(
      toPlanProps(
        row,
        actions.map((a) => a.id),
      ),
    );
  }

  async findByResolutionIdForUpdate(resolutionId: string): Promise<ImprovementPlan | null> {
    const client = this.dbProvider.get();
    const rows = await client.$queryRaw<ImprovementPlanRow[]>`
      SELECT
        "id",
        "programId",
        "year",
        "status"::text AS "status",
        "resolutionId",
        "submittedAt",
        "approvedAt",
        "createdBy",
        "createdAt",
        "updatedAt"
      FROM "improvement_plans"
      WHERE "resolutionId" = ${resolutionId}
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) return null;

    const actions = await client.improvementAction.findMany({
      where: { planId: row.id },
      select: { id: true },
      orderBy: [{ year: 'asc' }, { sequence: 'asc' }],
    });

    return ImprovementPlan.restore(
      toPlanProps(
        row,
        actions.map((a) => a.id),
      ),
    );
  }

  async submitForApproval(plan: ImprovementPlan): Promise<boolean> {
    const props = plan.snapshot();
    try {
      const updated = await this.dbProvider.get().improvementPlan.updateMany({
        where: { id: props.id, status: 'DRAFT' },
        data: {
          status: 'PENDING_APPROVAL',
          resolutionId: props.resolutionId,
          submittedAt: props.submittedAt,
          updatedAt: props.updatedAt,
        },
      });
      return updated.count === 1;
    } catch (error) {
      if (isUniqueViolation(error) && uniqueViolationText(error).includes('resolutionId')) {
        throw new ImprovementPlanResolutionNotEligibleError(
          'La resolución indicada ya está vinculada a otro plan de mejora.',
        );
      }
      throw error;
    }
  }

  async approvePlanAndActions(plan: ImprovementPlan): Promise<boolean> {
    const props = plan.snapshot();
    const client = this.dbProvider.get();
    const updated = await client.improvementPlan.updateMany({
      where: { id: props.id, status: 'PENDING_APPROVAL' },
      data: {
        status: 'APPROVED',
        approvedAt: props.approvedAt,
        updatedAt: props.updatedAt,
      },
    });
    if (updated.count !== 1) return false;

    await client.improvementAction.updateMany({
      where: { planId: props.id, status: 'IDENTIFIED' },
      data: { status: 'APPROVED', updatedAt: props.approvedAt ?? props.updatedAt },
    });

    return true;
  }

  async markFollowUpStarted(plan: ImprovementPlan): Promise<boolean> {
    const props = plan.snapshot();
    const updated = await this.dbProvider.get().improvementPlan.updateMany({
      where: { id: props.id, status: 'APPROVED' },
      data: { status: 'IN_FOLLOW_UP', updatedAt: props.updatedAt },
    });
    return updated.count === 1;
  }

  async listActionStatuses(
    planId: string,
  ): Promise<readonly ('IDENTIFIED' | 'APPROVED' | 'IN_PROGRESS' | 'IMPLEMENTED' | 'EVALUATED')[]> {
    const rows = await this.dbProvider.get().improvementAction.findMany({
      where: { planId },
      select: { status: true },
    });
    return rows.map((row) => row.status);
  }

  async closeFollowUp(plan: ImprovementPlan): Promise<boolean> {
    const props = plan.snapshot();
    const updated = await this.dbProvider.get().improvementPlan.updateMany({
      where: { id: props.id, status: 'IN_FOLLOW_UP' },
      data: { status: 'CLOSED', updatedAt: props.updatedAt },
    });
    return updated.count === 1;
  }

  async list(filter: ListImprovementPlansFilter): Promise<ImprovementPlanPage> {
    const where = {
      ...(filter.year !== undefined ? { year: filter.year } : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };
    const client = this.dbProvider.get();
    const [rows, total] = await Promise.all([
      client.improvementPlan.findMany({
        where,
        include: {
          actions: { select: { id: true }, orderBy: [{ year: 'asc' }, { sequence: 'asc' }] },
          _count: { select: { actions: true } },
        },
        orderBy: [{ year: 'desc' }, { createdAt: 'desc' }],
        skip: (filter.page - 1) * filter.pageSize,
        take: filter.pageSize,
      }),
      client.improvementPlan.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        plan: toPlanProps(
          row,
          row.actions.map((a) => a.id),
        ),
        actionCount: row._count.actions,
      })),
      total,
    };
  }

  async findDetailById(id: string): Promise<ImprovementPlanDetail | null> {
    const row = await this.dbProvider.get().improvementPlan.findUnique({
      where: { id },
      include: {
        actions: {
          include: {
            attributes: { select: { attributeId: true }, orderBy: { attributeId: 'asc' } },
            objectives: { select: { objectiveId: true }, orderBy: { objectiveId: 'asc' } },
          },
          orderBy: [{ year: 'asc' }, { sequence: 'asc' }],
        },
      },
    });
    if (!row) return null;

    return {
      plan: toPlanProps(
        row,
        row.actions.map((a) => a.id),
      ),
      actions: row.actions.map((a) => toActionProps(a)),
    };
  }
}
