import { listImprovementActionsResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  buildImprovementAction,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { PrismaImprovementActionRepository } from '../prisma/prisma-improvement-action-repository.js';

describe('GET /improvement-actions (PostgreSQL real, HU-064, T-064-17)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-list-http',
  });
  const emailSender = new InMemoryEmailSender();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);
  const repository = new PrismaImprovementActionRepository(unitOfWork);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger: auditServices.auditLogger,
        dbProvider: unitOfWork,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const list = (token: string, query = '') =>
    request(app).get(`/improvement-actions${query}`).set('Authorization', `Bearer ${token}`);

  it('lists the actions newest first with pagination and an origin filter', async () => {
    const viewer = await createActor(['ADMINISTRATOR']);
    const scenario = await createImprovementScenario(prisma);
    await unitOfWork.run(async () => {
      await repository.create(buildImprovementAction(scenario, 1));
      await repository.create(buildImprovementAction(scenario, 2));
      await repository.create(buildImprovementAction(scenario, 3));
    });

    const page = await list(viewer.token, '?page=1&pageSize=2');
    const filtered = await list(
      viewer.token,
      `?attributeResultId=${scenario.attributeResultId}&status=IDENTIFIED`,
    );

    expect(page.status).toBe(200);
    const body = listImprovementActionsResponseSchema.parse(page.body);
    expect(body).toMatchObject({ total: 3, page: 1, pageSize: 2 });
    expect(body.items.map((item) => item.sequence)).toEqual([3, 2]);
    expect(body.items[0]).toMatchObject({
      code: `AM-${scenario.programCode}-03/2027`,
      attributeResultId: scenario.attributeResultId,
      minutesId: null,
    });
    expect(listImprovementActionsResponseSchema.parse(filtered.body).total).toBe(3);
  }, 5_000);

  it('answers 200 with an empty page when there is nothing yet or the page is past the end', async () => {
    const viewer = await createActor(['COMMITTEE_MEMBER']);

    const empty = await list(viewer.token);
    const pastEnd = await list(viewer.token, '?page=50');

    expect(empty.status).toBe(200);
    expect(listImprovementActionsResponseSchema.parse(empty.body)).toMatchObject({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
    expect(listImprovementActionsResponseSchema.parse(pastEnd.body).items).toEqual([]);
  }, 5_000);

  it.each([
    ['an oversized page', '?pageSize=101'],
    ['a page of zero', '?page=0'],
    ['a page over the limit', '?page=100001'],
    ['an unknown status', '?status=DONE'],
    ['a text instead of a number', '?pageSize=abc'],
    ['an unknown parameter', '?sort=asc'],
    ['an over-long result id', `?attributeResultId=${'x'.repeat(65)}`],
  ])(
    'answers 400 for %s',
    async (_label, query) => {
      const viewer = await createActor(['COMMITTEE_PRESIDENT']);

      const response = await list(viewer.token, query);

      expect(response.status).toBe(400);
    },
    5_000,
  );

  it('answers 401 without a token', async () => {
    const response = await request(app).get('/improvement-actions');

    expect(response.status).toBe(401);
  }, 5_000);

  it('answers 403 and audits the denial for an actor with no permission', async () => {
    const actor = await createActor([]);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/improvement-actions',
      authHeader: actor.authHeader,
      actorId: actor.user.id,
      expectedPermission: 'accion_mejora.ver',
    });
  }, 5_000);
});
