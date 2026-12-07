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
import {
  createPlanAssessmentFixture,
  createPlanAssessmentItemFixture,
} from '../../../../test/factories/plan-assessments.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { ApprovePlanAssessmentUseCase } from '../../application/approve-plan-assessment.js';
import { SavePlanAssessmentItemsUseCase } from '../../application/save-plan-assessment-items.js';
import {
  PlanAssessmentAlreadyApprovedError,
  PlanAssessmentNotEditableError,
} from '../../domain/errors/plan-assessment-errors.js';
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

describe('ApprovePlanAssessmentUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  async function seedReadyDraftPlan(suffix: string) {
    const fixture = await createPlanAssessmentFixture(prisma);
    const studyPlan = await createStudyPlanFixture(prisma, {
      programId: fixture.programId,
      createProgram: false,
      status: 'CURRENT',
    });
    const course = await createCourseFixture(prisma, {
      studyPlanId: studyPlan.studyPlanId,
      code: `SI-7${suffix}`,
    });
    const matrix = await createAlignmentMatrixFixture(prisma, {
      programId: fixture.programId,
      studyPlanId: studyPlan.studyPlanId,
      catalogVersionId: fixture.catalogVersionId,
    });

    for (const attributeId of fixture.attributeIds) {
      await createAlignmentMarkFixture(prisma, {
        matrixId: matrix.matrixId,
        courseId: course.courseId,
        attributeId,
      });
      await createPlanAssessmentItemFixture(prisma, {
        planId: fixture.planId,
        attributeId,
        measurementType: 'DIRECT',
        weight: 70,
        courseIds: [course.courseId],
        focus: 'Enfoque inicial',
      });
      await createPlanAssessmentItemFixture(prisma, {
        planId: fixture.planId,
        attributeId,
        measurementType: 'INDIRECT',
        weight: 30,
        courseIds: [],
        focus: 'Percepción inicial',
      });
    }

    return { fixture, courseId: course.courseId };
  }

  it('approves exactly once and audits once under simultaneous approvals', async () => {
    const useCase = new ApprovePlanAssessmentUseCase({
      planRepository: new PrismaPlanAssessmentRepository(uow),
      itemRepository: new PrismaPlanAssessmentItemRepository(uow),
      sourceReader: new PrismaPlanAssessmentSourceReader(uow),
      defaultsReader: STATIC_DEFAULTS,
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const { fixture } = await seedReadyDraftPlan(`A${round}`);

      const gate = createStartGate();
      const tasks = Array.from({ length: 5 }, (_, index) =>
        (async () => {
          await gate.ready;
          return useCase.execute({
            planId: fixture.planId,
            actorId: `president-${round}-${index}`,
          });
        })(),
      );

      await Promise.resolve();
      gate.release();

      const settled = await Promise.allSettled(tasks);
      const fulfilled = settled.filter((result) => result.status === 'fulfilled');
      const rejected = settled.filter((result) => result.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(4);
      for (const failure of rejected) {
        if (failure.status === 'rejected') {
          expect(failure.reason).toBeInstanceOf(PlanAssessmentAlreadyApprovedError);
        }
      }

      const auditCount = await prisma.auditLog.count({
        where: { entity: 'PlanAssessment', entityId: fixture.planId, action: 'UPDATE' },
      });
      expect(auditCount).toBe(1);
    }
  }, 5_000);

  it('never persists rows saved after the approval under simultaneous saves and approvals', async () => {
    const planRepository = new PrismaPlanAssessmentRepository(uow);
    const itemRepository = new PrismaPlanAssessmentItemRepository(uow);
    const sourceReader = new PrismaPlanAssessmentSourceReader(uow);

    const approveUseCase = new ApprovePlanAssessmentUseCase({
      planRepository,
      itemRepository,
      sourceReader,
      defaultsReader: STATIC_DEFAULTS,
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    const saveUseCase = new SavePlanAssessmentItemsUseCase({
      planRepository,
      itemRepository,
      sourceReader,
      defaultsReader: STATIC_DEFAULTS,
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const { fixture, courseId } = await seedReadyDraftPlan(`B${round}`);
      const targetAttributeId = fixture.attributeIds[0]!;

      const gate = createStartGate();
      const tasks = [
        (async () => {
          await gate.ready;
          return approveUseCase.execute({
            planId: fixture.planId,
            actorId: `president-${round}`,
          });
        })(),
        ...Array.from({ length: 4 }, (_, index) =>
          (async () => {
            await gate.ready;
            return saveUseCase.execute({
              planId: fixture.planId,
              actorId: `member-${round}-${index}`,
              attributeId: targetAttributeId,
              items: [
                {
                  measurementType: 'DIRECT',
                  focus: `Cambio tardío ${index}`,
                  weight: 70,
                  method: 'Rúbrica',
                  courseIds: [courseId],
                  evidence: 'Informe',
                  responsible: 'Docente',
                  frequency: 'Semestral',
                  target: 70,
                },
                {
                  measurementType: 'INDIRECT',
                  focus: 'Percepción inicial',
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
          })(),
        ),
      ];

      await Promise.resolve();
      gate.release();

      const settled = await Promise.allSettled(tasks);
      const approveResult = settled[0]!;
      expect(approveResult.status).toBe('fulfilled');

      const saveResults = settled.slice(1);
      let succeededSaves = 0;
      for (const saveResult of saveResults) {
        if (saveResult.status === 'fulfilled') {
          succeededSaves += 1;
        } else {
          expect(saveResult.reason).toBeInstanceOf(PlanAssessmentNotEditableError);
        }
      }

      const finalPlan = await planRepository.findById(fixture.planId);
      expect(finalPlan?.status).toBe('APPROVED');

      const updateAudits = await prisma.auditLog.findMany({
        where: { entity: 'PlanAssessment', entityId: fixture.planId, action: 'UPDATE' },
        orderBy: { timestamp: 'asc' },
      });

      expect(updateAudits).toHaveLength(succeededSaves + 1);
      const lastAudit = updateAudits[updateAudits.length - 1]!;
      expect((lastAudit.after as { status?: string }).status).toBe('APPROVED');
    }
  }, 5_000);
});
