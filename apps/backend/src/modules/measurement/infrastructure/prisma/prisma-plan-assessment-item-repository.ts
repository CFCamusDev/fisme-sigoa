import { randomUUID } from 'node:crypto';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { PlanAssessmentItem } from '../../domain/entities/plan-assessment-item.js';
import type {
  ApplyAttributeChangesInput,
  PlanAssessmentItemRepository,
} from '../../domain/ports/plan-assessment-item-repository.js';
import { mapPrismaPlanAssessmentItemRowToDomain } from './prisma-plan-assessment-item-mapper.js';

export class PrismaPlanAssessmentItemRepository implements PlanAssessmentItemRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async listByPlan(planId: string): Promise<readonly PlanAssessmentItem[]> {
    const rows = await this.dbProvider.get().planAssessmentItem.findMany({
      where: { planId },
      include: {
        courses: {
          include: {
            course: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
          },
          orderBy: [{ course: { cycle: 'asc' } }, { course: { code: 'asc' } }],
        },
      },
      orderBy: [{ attribute: { order: 'asc' } }, { measurementType: 'asc' }],
    });

    return rows.map(mapPrismaPlanAssessmentItemRowToDomain);
  }

  async applyAttributeChanges(input: ApplyAttributeChangesInput): Promise<void> {
    const db = this.dbProvider.get();

    if (input.toDeleteTypes.length > 0) {
      await db.planAssessmentItem.deleteMany({
        where: {
          planId: input.planId,
          attributeId: input.attributeId,
          measurementType: { in: [...input.toDeleteTypes] },
        },
      });
    }

    const now = new Date();

    for (const item of input.toUpsert) {
      const candidateId = randomUUID();
      const upsertedRows = await db.$queryRaw<{ id: string }[]>`
        INSERT INTO "plan_assessment_items" (
          "id",
          "planId",
          "attributeId",
          "measurementType",
          "focus",
          "weight",
          "method",
          "evidence",
          "responsible",
          "frequency",
          "target",
          "createdBy",
          "updatedBy",
          "createdAt",
          "updatedAt"
        )
        VALUES (
          ${candidateId},
          ${input.planId},
          ${input.attributeId},
          ${item.measurementType}::"MeasurementType",
          ${item.focus},
          ${item.weight},
          ${item.method},
          ${item.evidence},
          ${item.responsible},
          ${item.frequency},
          ${item.target},
          ${input.actorId},
          ${null},
          ${now},
          ${now}
        )
        ON CONFLICT ("planId", "attributeId", "measurementType")
        DO UPDATE SET
          "focus" = EXCLUDED."focus",
          "weight" = EXCLUDED."weight",
          "method" = EXCLUDED."method",
          "evidence" = EXCLUDED."evidence",
          "responsible" = EXCLUDED."responsible",
          "frequency" = EXCLUDED."frequency",
          "target" = EXCLUDED."target",
          "updatedBy" = ${input.actorId},
          "updatedAt" = ${now}
        RETURNING "id"
      `;

      const itemId = upsertedRows[0]!.id;

      await db.planAssessmentItemCourse.deleteMany({
        where: { itemId },
      });

      if (item.courseIds.length > 0) {
        await db.planAssessmentItemCourse.createMany({
          data: item.courseIds.map((courseId) => ({ itemId, courseId })),
        });
      }
    }
  }
}
