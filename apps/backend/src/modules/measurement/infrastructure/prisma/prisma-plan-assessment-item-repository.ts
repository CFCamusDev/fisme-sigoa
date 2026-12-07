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

    for (const item of input.toUpsert) {
      await db.planAssessmentItem.upsert({
        where: {
          planId_attributeId_measurementType: {
            planId: input.planId,
            attributeId: input.attributeId,
            measurementType: item.measurementType,
          },
        },
        create: {
          planId: input.planId,
          attributeId: input.attributeId,
          measurementType: item.measurementType,
          focus: item.focus,
          weight: item.weight,
          method: item.method,
          evidence: item.evidence,
          responsible: item.responsible,
          frequency: item.frequency,
          target: item.target,
          createdBy: input.actorId,
          updatedBy: null,
          courses:
            item.courseIds.length > 0
              ? {
                  create: item.courseIds.map((courseId) => ({ courseId })),
                }
              : undefined,
        },
        update: {
          focus: item.focus,
          weight: item.weight,
          method: item.method,
          evidence: item.evidence,
          responsible: item.responsible,
          frequency: item.frequency,
          target: item.target,
          updatedBy: input.actorId,
          courses: {
            deleteMany: {},
            ...(item.courseIds.length > 0
              ? {
                  create: item.courseIds.map((courseId) => ({ courseId })),
                }
              : {}),
          },
        },
      });
    }
  }
}
