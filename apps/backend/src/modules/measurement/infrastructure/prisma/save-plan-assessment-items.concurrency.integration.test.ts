import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createAlignmentMarkFixture,
  createAlignmentMatrixFixture,
} from '../../../../test/factories/alignment-matrices.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createPlanAssessmentFixture } from '../../../../test/factories/plan-assessments.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { SavePlanAssessmentItemsUseCase } from '../../application/save-plan-assessment-items.js';
import type { PlanAssessmentDefaultsReader } from '../../domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentPermissionChecker } from '../../domain/ports/plan-assessment-permission-checker.js';
import { PrismaPlanAssessmentItemRepository } from './prisma-plan-assessment-item-repository.js';
import { PrismaPlanAssessmentRepository } from './prisma-plan-assessment-repository.js';
import { PrismaPlanAssessmentSourceReader } from './prisma-plan-assessment-source-reader.js';

const ALLOW_ALL: PlanAssessmentPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

const STATIC_DEFAULTS: PlanAssessmentDefaultsReader = {
  async resolve() {
    return { directWeight: 70, indirectWeight: 30, target: 70 };
  },
};

function createStartGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

describe('SavePlanAssessmentItemsUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('keeps one row per type and a coherent audit trail under simultaneous saves', async () => {
    const itemRepository = new PrismaPlanAssessmentItemRepository(uow);
    const useCase = new SavePlanAssessmentItemsUseCase({
      planRepository: new PrismaPlanAssessmentRepository(uow),
      itemRepository,
      sourceReader: new PrismaPlanAssessmentSourceReader(uow),
      defaultsReader: STATIC_DEFAULTS,
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const fixture = await createPlanAssessmentFixture(prisma);
      const studyPlan = await createStudyPlanFixture(prisma, {
        programId: fixture.programId,
        createProgram: false,
        status: 'CURRENT',
      });
      const course = await createCourseFixture(prisma, {
        studyPlanId: studyPlan.studyPlanId,
        code: `SI-50${round}`,
      });
      const matrix = await createAlignmentMatrixFixture(prisma, {
        programId: fixture.programId,
        studyPlanId: studyPlan.studyPlanId,
        catalogVersionId: fixture.catalogVersionId,
      });

      const [attr1, attr2] = fixture.attributeIds;
      await createAlignmentMarkFixture(prisma, {
        matrixId: matrix.matrixId,
        courseId: course.courseId,
        attributeId: attr1!,
      });
      await createAlignmentMarkFixture(prisma, {
        matrixId: matrix.matrixId,
        courseId: course.courseId,
        attributeId: attr2!,
      });

      const gate = createStartGate();
      const tasks = Array.from({ length: 5 }, (_, index) => {
        const targetAttributeId = index < 3 ? attr1! : attr2!;
        return (async () => {
          await gate.ready;
          return useCase.execute({
            actorId: `actor-round-${round}-${index}`,
            planId: fixture.planId,
            attributeId: targetAttributeId,
            items: [
              {
                measurementType: 'DIRECT',
                focus: 'Enfoque directo compartido',
                weight: 70,
                method: 'Rúbrica',
                courseIds: [course.courseId],
                evidence: 'Informe',
                responsible: 'Docente',
                frequency: 'Semestral',
                target: 70,
              },
              {
                measurementType: 'INDIRECT',
                focus: 'Enfoque indirecto compartido',
                weight: 30,
                method: 'Encuesta',
                courseIds: [],
                evidence: 'Reporte',
                responsible: 'Comité',
                frequency: 'Anual',
                target: 70,
              },
            ],
          });
        })();
      });

      await Promise.resolve();
      gate.release();

      const results = await Promise.all(tasks);
      const changedCount = results.filter((result) => result.changed).length;

      expect(changedCount).toBe(2);

      const items = await itemRepository.listByPlan(fixture.planId);
      const attr1Items = items.filter((item) => item.attributeId === attr1);
      const attr2Items = items.filter((item) => item.attributeId === attr2);

      expect(attr1Items.map((i) => i.measurementType)).toEqual(['DIRECT', 'INDIRECT']);
      expect(attr2Items.map((i) => i.measurementType)).toEqual(['DIRECT', 'INDIRECT']);

      const auditCount = await prisma.auditLog.count({
        where: { entity: 'PlanAssessment', entityId: fixture.planId, action: 'UPDATE' },
      });
      expect(auditCount).toBe(2);
    }
  }, 5_000);
});
