import { ConflictError } from '../../../../shared/errors/app-error.js';
import type { StudyPlan as PrismaStudyPlanRow } from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { StudyPlan } from '../../domain/entities/study-plan.js';
import { StudyPlanAlreadyExistsError } from '../../domain/errors/study-plan-already-exists-error.js';
import type {
  CreateStudyPlanInput,
  ListStudyPlansPageInput,
  ListStudyPlansPageResult,
  SetStudyPlanStatusInput,
  StudyPlanRepository,
} from '../../domain/ports/study-plan-repository.js';
import { mapPrismaStudyPlanRowToDomain } from './prisma-study-plan-mapper.js';

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2002';
}

function violationText(error: unknown): string {
  const { meta, message } = error as { meta?: unknown; message?: string };
  return `${JSON.stringify(meta ?? {})} ${message ?? ''}`;
}

export class PrismaStudyPlanRepository implements StudyPlanRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async lockProgram(programId: string): Promise<void> {
    await this.dbProvider.get().$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "programs"
      WHERE "id" = ${programId}
      FOR UPDATE
    `;
  }

  async listByProgram(programId: string): Promise<readonly StudyPlan[]> {
    const rows = await this.dbProvider.get().studyPlan.findMany({
      where: { programId },
      orderBy: [{ curriculumNumber: 'desc' }, { version: 'desc' }, { id: 'desc' }],
    });

    return rows.map(mapPrismaStudyPlanRowToDomain);
  }

  async findById(id: string): Promise<StudyPlan | null> {
    const row = await this.dbProvider.get().studyPlan.findUnique({
      where: { id },
    });

    return row ? mapPrismaStudyPlanRowToDomain(row) : null;
  }

  async findByIdForUpdate(id: string): Promise<StudyPlan | null> {
    const rows = await this.dbProvider.get().$queryRaw<PrismaStudyPlanRow[]>`
      SELECT
        "id",
        "programId",
        "curriculumNumber",
        "version",
        "status",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
      FROM "study_plans"
      WHERE "id" = ${id}
      FOR UPDATE
    `;

    const row = rows[0];
    return row ? mapPrismaStudyPlanRowToDomain(row) : null;
  }

  async findCurrent(programId: string): Promise<StudyPlan | null> {
    const row = await this.dbProvider.get().studyPlan.findFirst({
      where: { programId, status: 'CURRENT' },
    });

    return row ? mapPrismaStudyPlanRowToDomain(row) : null;
  }

  async listPage(input: ListStudyPlansPageInput): Promise<ListStudyPlansPageResult> {
    const db = this.dbProvider.get();
    const skip = (input.page - 1) * input.pageSize;

    const [rows, total] = await Promise.all([
      db.studyPlan.findMany({
        where: { programId: input.programId },
        orderBy: [
          { status: 'asc' },
          { curriculumNumber: 'desc' },
          { version: 'desc' },
          { id: 'desc' },
        ],
        skip,
        take: input.pageSize,
      }),
      db.studyPlan.count({
        where: { programId: input.programId },
      }),
    ]);

    return {
      items: rows.map(mapPrismaStudyPlanRowToDomain),
      total,
    };
  }

  async create(input: CreateStudyPlanInput): Promise<StudyPlan> {
    try {
      const row = await this.dbProvider.get().studyPlan.create({
        data: {
          ...(input.id ? { id: input.id } : {}),
          programId: input.programId,
          curriculumNumber: input.curriculumNumber,
          version: input.version,
          status: input.status,
          createdBy: input.actorId,
          updatedBy: null,
          createdAt: input.now,
          updatedAt: input.now,
        },
      });

      return mapPrismaStudyPlanRowToDomain(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        const text = violationText(error);
        if (
          text.includes('curriculumNumber') ||
          text.includes('version') ||
          text.includes('study_plans_programId_curriculumNumber_version_key')
        ) {
          throw new StudyPlanAlreadyExistsError(input.curriculumNumber, input.version);
        }
        throw new ConflictError('Ya existe un plan de estudios vigente para el programa.');
      }
      throw error;
    }
  }

  async setStatus(input: SetStudyPlanStatusInput): Promise<StudyPlan> {
    try {
      const row = await this.dbProvider.get().studyPlan.update({
        where: { id: input.id },
        data: {
          status: input.status,
          updatedBy: input.actorId,
          updatedAt: input.now,
        },
      });

      return mapPrismaStudyPlanRowToDomain(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('Ya existe un plan de estudios vigente para el programa.');
      }
      throw error;
    }
  }
}
