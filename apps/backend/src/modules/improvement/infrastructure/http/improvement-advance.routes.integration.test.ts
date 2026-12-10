import { advanceImprovementActionResponseSchema } from '@sigoa/shared';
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
  createImprovementActionFixture,
  createImprovementPlanFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

const ROUNDS = 3;
const CONCURRENCY = 5;

describe('POST /improvement-actions/:id/advance (PostgreSQL real, HU-066, T-066-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-advance-http',
  });
  const emailSender = new InMemoryEmailSender();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);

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

  const advance = (
    token: string,
    actionId: string,
    body: unknown = { targetStatus: 'IN_PROGRESS' },
  ) =>
    request(app)
      .post(`/improvement-actions/${actionId}/advance`)
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);

  /** Docente responsable, acción Aprobada y su plan Aprobado. */
  async function createApprovedAction(options: { withPlan?: boolean } = {}) {
    const teacher = await createActor(['TEACHER']);
    const scenario = await createImprovementScenario(prisma, { memberUserId: teacher.user.id });
    const planId =
      options.withPlan === false ? null : await createImprovementPlanFixture(prisma, scenario);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      {
        status: 'APPROVED',
        planId,
      },
    );
    return { teacher, scenario, planId, actionId };
  }

  it('starts an approved action of the responsible, records the date and audits it (CA1)', async () => {
    const { teacher, actionId } = await createApprovedAction();

    const response = await advance(teacher.token, actionId);

    expect(response.status).toBe(200);
    const dto = advanceImprovementActionResponseSchema.parse(response.body);
    expect(dto).toMatchObject({ id: actionId, status: 'IN_PROGRESS' });
    expect(Date.parse(dto.startedAt as string)).toBeGreaterThan(Date.now() - 60_000);
    const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
    expect(row.status).toBe('IN_PROGRESS');
    expect(row.startedAt).not.toBeNull();
    const audit = await prisma.auditLog.findMany({
      where: { entity: 'ImprovementAction', entityId: actionId },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: 'STATE_CHANGE', actor: teacher.user.id });
    expect(audit[0]?.before).toMatchObject({ status: 'APPROVED', startedAt: null });
    expect(audit[0]?.after).toMatchObject({ status: 'IN_PROGRESS' });
  }, 5_000);

  it('moves the approved plan to in follow-up with the first action and audits the plan', async () => {
    const { teacher, planId, actionId, scenario } = await createApprovedAction();
    const secondActionId = await createImprovementActionFixture(
      prisma,
      scenario,
      2,
      {},
      {
        status: 'APPROVED',
        planId,
      },
    );

    await advance(teacher.token, actionId);
    await advance(teacher.token, secondActionId);

    const plan = await prisma.improvementPlan.findUniqueOrThrow({
      where: { id: planId as string },
    });
    expect(plan.status).toBe('IN_FOLLOW_UP');
    const planAudit = await prisma.auditLog.findMany({
      where: { entity: 'ImprovementPlan', entityId: planId as string },
    });
    expect(planAudit).toHaveLength(1);
    expect(planAudit[0]?.after).toMatchObject({ status: 'IN_FOLLOW_UP' });
  }, 5_000);

  it('lets the committee start the action of another responsible with global scope', async () => {
    const { actionId } = await createApprovedAction();
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await advance(president.token, actionId);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'IN_PROGRESS' });
  }, 5_000);

  it('starts an action that belongs to no plan and leaves its date set', async () => {
    const { teacher, actionId } = await createApprovedAction({ withPlan: false });

    const response = await advance(teacher.token, actionId);

    expect(response.status).toBe(200);
    expect(advanceImprovementActionResponseSchema.parse(response.body)).toMatchObject({
      planId: null,
      status: 'IN_PROGRESS',
    });
  }, 5_000);

  it('answers 403 for an action of another responsible and changes nothing (CA3)', async () => {
    const { actionId } = await createApprovedAction();
    const stranger = await createActor(['TEACHER']);

    const response = await advance(stranger.token, actionId);

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ error: { code: 'FORBIDDEN' } });
    const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
    expect(row).toMatchObject({ status: 'APPROVED', startedAt: null });
    expect(
      await prisma.auditLog.count({ where: { entity: 'ImprovementAction', entityId: actionId } }),
    ).toBe(0);
    const denial = await prisma.auditLog.findFirst({
      where: { actor: stranger.user.id, action: 'ACCESS_DENIED' },
    });
    expect(denial?.after).toMatchObject({ reason: 'NOT_OWNER' });
  }, 5_000);

  it.each([
    ['an actor with no roles', [] as string[]],
    ['a view-only administrator', ['ADMINISTRATOR']],
  ])(
    'answers 403 and audits the denial for %s',
    async (_label, roles) => {
      const { actionId } = await createApprovedAction();
      const actor = await createActor(roles);

      await expectForbiddenWithoutPermission({
        app,
        prisma,
        method: 'post',
        path: `/improvement-actions/${actionId}/advance`,
        authHeader: actor.authHeader,
        actorId: actor.user.id,
        expectedPermission: 'accion_mejora.avanzar',
        body: { targetStatus: 'IN_PROGRESS' },
      });

      const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
      expect(row.status).toBe('APPROVED');
    },
    5_000,
  );

  it('answers 401 without a token', async () => {
    const response = await request(app)
      .post('/improvement-actions/action-1/advance')
      .send({ targetStatus: 'IN_PROGRESS' });

    expect(response.status).toBe(401);
  }, 5_000);

  it.each([
    ['an unreachable target status', { targetStatus: 'EVALUATED' }],
    ['an empty body', {}],
    ['an unknown field', { targetStatus: 'IN_PROGRESS', force: true }],
    ['a non-string target', { targetStatus: 1 }],
  ])(
    'answers 400 and keeps the action approved for %s',
    async (_label, body) => {
      const { teacher, actionId } = await createApprovedAction();

      const response = await advance(teacher.token, actionId, body);

      expect(response.status).toBe(400);
      const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
      expect(row.status).toBe('APPROVED');
    },
    5_000,
  );

  it('answers 400 for an identifier over the limit and for query parameters', async () => {
    const teacher = await createActor(['TEACHER']);

    const longId = await advance(teacher.token, 'a'.repeat(65));
    const withQuery = await request(app)
      .post('/improvement-actions/action-1/advance?force=true')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ targetStatus: 'IN_PROGRESS' });

    expect(longId.status).toBe(400);
    expect(withQuery.status).toBe(400);
  }, 5_000);

  it('answers 404 for an unknown action when the actor has global scope', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await advance(president.token, 'missing-action');

    expect(response.status).toBe(404);
  }, 5_000);

  it('answers 409 for an action that is not approved yet', async () => {
    const teacher = await createActor(['TEACHER']);
    const scenario = await createImprovementScenario(prisma, { memberUserId: teacher.user.id });
    const actionId = await createImprovementActionFixture(prisma, scenario, 1);

    const response = await advance(teacher.token, actionId);

    expect(response.status).toBe(409);
    const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
    expect(row.status).toBe('IDENTIFIED');
  }, 5_000);

  it('answers 409 when the action was already started and audits once', async () => {
    const { teacher, actionId } = await createApprovedAction();

    const first = await advance(teacher.token, actionId);
    const second = await advance(teacher.token, actionId);

    expect(first.status).toBe(200);
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({
      error: { message: 'La acción de mejora ya fue iniciada.' },
    });
    expect(
      await prisma.auditLog.count({ where: { entity: 'ImprovementAction', entityId: actionId } }),
    ).toBe(1);
  }, 5_000);

  it('lets exactly one of N concurrent starts win', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { teacher, actionId, planId } = await createApprovedAction();

      const responses = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => advance(teacher.token, actionId)),
      );

      expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
      expect(responses.filter((response) => response.status === 409)).toHaveLength(CONCURRENCY - 1);
      expect(
        await prisma.auditLog.count({ where: { entity: 'ImprovementAction', entityId: actionId } }),
      ).toBe(1);
      expect(
        await prisma.auditLog.count({
          where: { entity: 'ImprovementPlan', entityId: planId as string },
        }),
      ).toBe(1);
    }
  }, 15_000);
});
