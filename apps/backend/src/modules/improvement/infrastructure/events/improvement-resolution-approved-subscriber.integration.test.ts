import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createImprovementActionFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createRegisteredResolution } from '../../../../test/factories/resolutions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { ApproveResolutionUseCase } from '../../../resolutions/application/approve-resolution.js';
import type { ResolutionPdfStorage } from '../../../resolutions/domain/ports/resolution-pdf-storage.js';
import type { ResolutionPermissionChecker } from '../../../resolutions/domain/ports/resolution-permission-checker.js';
import { InProcessResolutionEventPublisher } from '../../../resolutions/infrastructure/events/in-process-resolution-event-publisher.js';
import { PrismaResolutionRepository } from '../../../resolutions/infrastructure/prisma/prisma-resolution-repository.js';
import { ApproveImprovementPlanUseCase } from '../../application/approve-improvement-plan.js';
import { ImprovementPlan } from '../../domain/entities/improvement-plan.js';
import { PrismaImprovementPlanRepository } from '../prisma/prisma-improvement-plan-repository.js';
import { createImprovementResolutionApprovedSubscriber } from './improvement-resolution-approved-subscriber.js';

const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

function createInMemoryPdfStorage(): ResolutionPdfStorage {
  return {
    upload: async () => ({
      provider: 'memory',
      publicId: `resolutions/${randomUUID()}`,
      url: 'https://storage.example.test/resolution.pdf',
      mimeType: 'application/pdf',
      sizeBytes: PDF_BYTES.length,
      sha256: '0'.repeat(64),
    }),
    discard: async () => undefined,
  };
}

const allowAllChecker: ResolutionPermissionChecker = {
  assertAllowed: async () => undefined,
};

describe('ImprovementResolutionApprovedSubscriber Integration (PostgreSQL real, T-065-06)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const { auditLogger } = createPrismaAuditServices(unitOfWork);
  const planRepository = new PrismaImprovementPlanRepository(unitOfWork);
  const resolutionRepository = new PrismaResolutionRepository(unitOfWork);

  it('approves the plan and its actions when the resolution is approved', async () => {
    await seedAuthorizationFast(prisma);
    const actor = await createAuthenticatedActor({ prisma, roles: ['COMMITTEE_PRESIDENT'] });
    const scenario = await createImprovementScenario(prisma);
    const actionA = await createImprovementActionFixture(prisma, scenario, 1);
    const actionB = await createImprovementActionFixture(prisma, scenario, 2);

    const resolutionId = await createRegisteredResolution(prisma, null, {
      type: 'IMPROVEMENT_PLAN',
      number: `RD-PM-${randomUUID().slice(0, 6)}/2027`,
      createdBy: actor.user.id,
    });

    const plan = ImprovementPlan.create({
      id: randomUUID(),
      programId: scenario.programId,
      year: 2027,
      actionIds: [actionA, actionB],
      createdBy: actor.user.id,
      now: new Date('2027-04-01T10:00:00.000Z'),
    });

    await unitOfWork.run(async () => {
      await planRepository.createAndLinkActions(plan);
      const pending = plan.submitForApproval({
        resolutionId,
        now: new Date('2027-04-02T10:00:00.000Z'),
      });
      await planRepository.submitForApproval(pending);
    });

    const approvePlanUseCase = new ApproveImprovementPlanUseCase({
      repository: planRepository,
      unitOfWork,
      auditLogger,
    });

    const approveResolutionUseCase = new ApproveResolutionUseCase({
      resolutionRepository,
      pdfStorage: createInMemoryPdfStorage(),
      eventPublisher: new InProcessResolutionEventPublisher([
        createImprovementResolutionApprovedSubscriber(approvePlanUseCase),
      ]),
      permissionChecker: allowAllChecker,
      unitOfWork,
      auditLogger,
    });

    await approveResolutionUseCase.execute({
      resolutionId,
      actorId: actor.user.id,
      file: {
        content: PDF_BYTES,
        originalName: 'resolucion.pdf',
        mimeType: 'application/pdf',
      },
    });

    const detail = await planRepository.findDetailById(plan.id);
    expect(detail?.plan.status).toBe('APPROVED');
    expect(detail?.plan.approvedAt).not.toBeNull();
    expect(detail?.actions.every((a) => a.status === 'APPROVED')).toBe(true);

    const auditCount = await prisma.auditLog.count({
      where: {
        entity: { in: ['ImprovementPlan', 'ImprovementAction'] },
        entityId: { in: [plan.id, actionA, actionB] },
        actor: actor.user.id,
      },
    });
    expect(auditCount).toBe(3);
  }, 5_000);

  it('ignores an improvement plan resolution with no linked plan', async () => {
    await seedAuthorizationFast(prisma);
    const actor = await createAuthenticatedActor({ prisma, roles: ['COMMITTEE_PRESIDENT'] });
    const resolutionId = await createRegisteredResolution(prisma, null, {
      type: 'IMPROVEMENT_PLAN',
      number: `RD-PM-UNLINKED-${randomUUID().slice(0, 6)}/2027`,
      createdBy: actor.user.id,
    });

    const approvePlanUseCase = new ApproveImprovementPlanUseCase({
      repository: planRepository,
      unitOfWork,
      auditLogger,
    });

    const approveResolutionUseCase = new ApproveResolutionUseCase({
      resolutionRepository,
      pdfStorage: createInMemoryPdfStorage(),
      eventPublisher: new InProcessResolutionEventPublisher([
        createImprovementResolutionApprovedSubscriber(approvePlanUseCase),
      ]),
      permissionChecker: allowAllChecker,
      unitOfWork,
      auditLogger,
    });

    const result = await approveResolutionUseCase.execute({
      resolutionId,
      actorId: actor.user.id,
      file: {
        content: PDF_BYTES,
        originalName: 'resolucion.pdf',
        mimeType: 'application/pdf',
      },
    });

    expect(result.status).toBe('APPROVED');
  }, 5_000);
});
