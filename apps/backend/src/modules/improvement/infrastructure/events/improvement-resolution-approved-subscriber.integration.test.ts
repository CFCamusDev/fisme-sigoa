import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createImprovementActionFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createRegisteredResolution } from '../../../../test/factories/resolutions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { ImprovementPlan } from '../../domain/entities/improvement-plan.js';
import { PrismaImprovementPlanRepository } from '../prisma/prisma-improvement-plan-repository.js';

const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

describe('ImprovementResolutionApprovedSubscriber Integration (PostgreSQL real, T-065-06)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-subscriber',
  });
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const { auditLogger } = createPrismaAuditServices(unitOfWork);
  const planRepository = new PrismaImprovementPlanRepository(unitOfWork);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger,
        dbProvider: unitOfWork,
        emailSender: new InMemoryEmailSender(),
        fileStorage: new InMemoryFileStorage(),
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('approves the plan and its actions when the resolution is approved', async () => {
    const actor = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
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

    const res = await request(app)
      .post(`/resolutions/${resolutionId}/approve`)
      .set('Authorization', actor.authHeader)
      .set('Content-Type', 'application/pdf')
      .send(PDF_BYTES);
    expect(res.status).toBe(200);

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

  it('rejects an improvement plan resolution with no linked plan with 409', async () => {
    const actor = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const resolutionId = await createRegisteredResolution(prisma, null, {
      type: 'IMPROVEMENT_PLAN',
      number: `RD-PM-UNLINKED-${randomUUID().slice(0, 6)}/2027`,
      createdBy: actor.user.id,
    });

    const res = await request(app)
      .post(`/resolutions/${resolutionId}/approve`)
      .set('Authorization', actor.authHeader)
      .set('Content-Type', 'application/pdf')
      .send(PDF_BYTES);

    expect(res.status).toBe(409);
    const row = await prisma.resolution.findUniqueOrThrow({ where: { id: resolutionId } });
    expect(row.status).toBe('REGISTERED');
  }, 5_000);
});
