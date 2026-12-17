import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import {
  ImprovementAction,
  type ImprovementActionProps,
  type ImprovementActionStatus,
} from '../../domain/entities/improvement-action.js';
import type {
  ImprovementActionPage,
  ImprovementActionRepository,
  ListImprovementActionsFilter,
} from '../../domain/ports/improvement-action-repository.js';

interface ImprovementActionRow {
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

const INCLUDE = {
  attributes: { select: { attributeId: true }, orderBy: { attributeId: 'asc' } },
  objectives: { select: { objectiveId: true }, orderBy: { objectiveId: 'asc' } },
} as const;

function toProps(row: ImprovementActionRow): ImprovementActionProps {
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

export class PrismaImprovementActionRepository implements ImprovementActionRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async allocateSequence(programId: string, year: number): Promise<number> {
    if (this.dbProvider.isInTransaction?.() === false) {
      throw new Error(
        'El correlativo de la acción de mejora solo se asigna dentro de una transacción.',
      );
    }
    // Una sola sentencia atómica: las asignaciones simultáneas se serializan sobre la fila del
    // programa y año, y cada una recibe un número distinto sin huecos.
    const rows = await this.dbProvider.get().$queryRaw<{ lastNumber: number }[]>`
      INSERT INTO "improvement_action_sequences" ("programId", "year", "lastNumber")
      VALUES (${programId}, ${year}, 1)
      ON CONFLICT ("programId", "year")
      DO UPDATE SET "lastNumber" = "improvement_action_sequences"."lastNumber" + 1
      RETURNING "lastNumber"`;
    const row = rows[0];
    if (!row) {
      throw new Error('No se pudo asignar el correlativo de la acción de mejora.');
    }
    return row.lastNumber;
  }

  async create(action: ImprovementAction): Promise<void> {
    const props = action.toProps();
    await this.dbProvider.get().improvementAction.create({
      data: {
        id: props.id,
        programId: props.programId,
        year: props.year,
        sequence: props.sequence,
        code: props.code,
        sourceType: props.source.type,
        attributeResultId:
          props.source.type === 'ATTRIBUTE_RESULT' ? props.source.attributeResultId : null,
        minutesId: props.source.type === 'MINUTES' ? props.source.minutesId : null,
        name: props.name,
        description: props.description,
        deadline: props.deadline,
        resources: props.resources,
        goals: props.goals,
        responsibleMemberId: props.responsibleMemberId,
        status: props.status,
        createdBy: props.createdBy,
        createdAt: props.createdAt,
        attributes: { create: props.attributeIds.map((attributeId) => ({ attributeId })) },
        objectives: { create: props.objectiveIds.map((objectiveId) => ({ objectiveId })) },
      },
    });
  }

  async findById(id: string): Promise<ImprovementAction | null> {
    return this.restore(id);
  }

  async findByIdForUpdate(id: string): Promise<ImprovementAction | null> {
    const client = this.dbProvider.get();
    const locked = await client.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "improvement_actions" WHERE "id" = ${id} FOR UPDATE`;
    return locked[0] ? this.restore(id) : null;
  }

  async findByIdForShare(id: string): Promise<ImprovementAction | null> {
    const client = this.dbProvider.get();
    const locked = await client.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "improvement_actions" WHERE "id" = ${id} FOR SHARE`;
    return locked[0] ? this.restore(id) : null;
  }

  async markStarted(action: ImprovementAction): Promise<boolean> {
    const props = action.toProps();
    const updated = await this.dbProvider.get().improvementAction.updateMany({
      where: { id: props.id, status: 'APPROVED' },
      data: { status: 'IN_PROGRESS', startedAt: props.startedAt, updatedAt: props.updatedAt },
    });
    return updated.count === 1;
  }

  async markImplemented(action: ImprovementAction): Promise<boolean> {
    const props = action.toProps();
    const updated = await this.dbProvider.get().improvementAction.updateMany({
      where: { id: props.id, status: 'IN_PROGRESS' },
      data: { status: 'IMPLEMENTED', updatedAt: props.updatedAt },
    });
    return updated.count === 1;
  }

  async markEvaluated(action: ImprovementAction): Promise<boolean> {
    const props = action.toProps();
    const updated = await this.dbProvider.get().improvementAction.updateMany({
      where: { id: props.id, status: 'IMPLEMENTED' },
      data: { status: 'EVALUATED', updatedAt: props.updatedAt },
    });
    return updated.count === 1;
  }

  private async restore(id: string): Promise<ImprovementAction | null> {
    const row = await this.dbProvider
      .get()
      .improvementAction.findUnique({ where: { id }, include: INCLUDE });
    return row ? ImprovementAction.restore(toProps(row)) : null;
  }

  async list(filter: ListImprovementActionsFilter): Promise<ImprovementActionPage> {
    const where = {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.attributeResultId ? { attributeResultId: filter.attributeResultId } : {}),
      ...(filter.withoutPlan === true
        ? { planId: null }
        : filter.withoutPlan === false
          ? { planId: { not: null } }
          : {}),
    };
    const client = this.dbProvider.get();
    const [rows, total] = await Promise.all([
      client.improvementAction.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ year: 'desc' }, { sequence: 'desc' }],
        skip: (filter.page - 1) * filter.pageSize,
        take: filter.pageSize,
      }),
      client.improvementAction.count({ where }),
    ]);
    return { items: rows.map((row) => toProps(row)), total };
  }
}
