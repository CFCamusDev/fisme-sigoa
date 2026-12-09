import { randomUUID } from 'node:crypto';
import type { PlanAssessment as PrismaPlanAssessmentRow } from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { PlanAssessment } from '../../domain/entities/plan-assessment.js';
import type {
  ApprovePlanAssessmentInput,
  CreateIfAbsentPlanAssessmentResult,
  CreatePlanAssessmentInput,
  PlanAssessmentRepository,
} from '../../domain/ports/plan-assessment-repository.js';
import { mapPrismaPlanAssessmentRowToDomain } from './prisma-plan-assessment-mapper.js';

export class PrismaPlanAssessmentRepository implements PlanAssessmentRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async findById(id: string): Promise<PlanAssessment | null> {
    const row = await this.dbProvider.get().planAssessment.findUnique({
      where: { id },
    });

    return row ? mapPrismaPlanAssessmentRowToDomain(row) : null;
  }

  async findByIdForUpdate(id: string): Promise<PlanAssessment | null> {
    const rows = await this.dbProvider.get().$queryRaw<PrismaPlanAssessmentRow[]>`
      SELECT
        "id",
        "executionId",
        "semesterId",
        "catalogVersionId",
        "status",
        "approvedBy",
        "approvedAt",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
      FROM "plan_assessments"
      WHERE "id" = ${id}
      FOR UPDATE
    `;

    const row = rows[0];
    return row ? mapPrismaPlanAssessmentRowToDomain(row) : null;
  }

  async findByExecution(executionId: string): Promise<PlanAssessment | null> {
    const row = await this.dbProvider.get().planAssessment.findUnique({
      where: { executionId },
    });

    return row ? mapPrismaPlanAssessmentRowToDomain(row) : null;
  }

  async createIfAbsent(
    input: CreatePlanAssessmentInput,
  ): Promise<CreateIfAbsentPlanAssessmentResult> {
    const db = this.dbProvider.get();
    const id = randomUUID();
    const now = new Date();

    const insertedCount = await db.$executeRaw`
      INSERT INTO "plan_assessments" (
        "id",
        "executionId",
        "semesterId",
        "catalogVersionId",
        "status",
        "approvedBy",
        "approvedAt",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
      )
      VALUES (
        ${id},
        ${input.executionId},
        ${input.semesterId},
        ${input.catalogVersionId},
        'DRAFT'::"PlanAssessmentStatus",
        ${null},
        ${null},
        ${input.createdBy},
        ${null},
        ${now},
        ${now}
      )
      ON CONFLICT ("executionId") DO NOTHING
    `;

    const plan = await this.findByExecution(input.executionId);
    if (!plan) {
      throw new Error(
        `No se pudo recuperar el Plan Assessment de la ejecución «${input.executionId}».`,
      );
    }

    return {
      plan,
      created: insertedCount > 0,
    };
  }

  async approve(input: ApprovePlanAssessmentInput): Promise<PlanAssessment | null> {
    const rows = await this.dbProvider.get().$queryRaw<PrismaPlanAssessmentRow[]>`
      UPDATE "plan_assessments"
      SET
        "status" = 'APPROVED'::"PlanAssessmentStatus",
        "approvedBy" = ${input.approvedBy},
        "approvedAt" = ${input.approvedAt},
        "updatedBy" = ${input.approvedBy},
        "updatedAt" = ${input.approvedAt}
      WHERE "id" = ${input.id}
        AND "status" = 'DRAFT'::"PlanAssessmentStatus"
      RETURNING
        "id",
        "executionId",
        "semesterId",
        "catalogVersionId",
        "status",
        "approvedBy",
        "approvedAt",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
    `;

    const row = rows[0];
    return row ? mapPrismaPlanAssessmentRowToDomain(row) : null;
  }
}
