import { evaluateActionImpactResponseSchema, improvementPlanDetailSchema } from '@sigoa/shared';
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

describe('POST /improvement-actions/:id/impact-evaluation (PostgreSQL real, HU-067, T-067-17)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-impact-http',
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

  const BODY = { assessment: 'El indicador del AG mejoró respecto al semestre anterior.' };

  const evaluate = (token: string, actionId: string, body: unknown = BODY) =>
    request(app)
      .post(`/improvement-actions/${actionId}/impact-evaluation`)
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);

  /** Docente responsable y su acción en el estado indicado dentro de un plan En seguimiento. */
  async function createAction(status: 'IN_PROGRESS' | 'IMPLEMENTED' | 'EVALUATED' = 'IMPLEMENTED') {
    const teacher = await createActor(['TEACHER']);
    const scenario = await createImprovementScenario(prisma, { memberUserId: teacher.user.id });
    const planId = await createImprovementPlanFixture(prisma, scenario, 'IN_FOLLOW_UP');
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      { status, planId },
    );
    return { teacher, scenario, planId, actionId };
  }

  it('evaluates the impact as committee, evaluates the action and audits both (CA2)', async () => {
    const { actionId } = await createAction();
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await evaluate(president.token, actionId);

    expect(response.status).toBe(201);
    const dto = evaluateActionImpactResponseSchema.parse(response.body);
    expect(dto.action).toMatchObject({ id: actionId, status: 'EVALUATED' });
    expect(dto.evaluation).toMatchObject({
      actionId,
      assessment: BODY.assessment,
      createdBy: president.user.id,
    });
    const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
    expect(row.status).toBe('EVALUATED');
    expect(await prisma.actionImpactEvaluation.count({ where: { actionId } })).toBe(1);
    const evaluationAudit = await prisma.auditLog.findMany({
      where: { entity: 'ActionImpactEvaluation', entityId: dto.evaluation.id },
    });
    expect(evaluationAudit).toHaveLength(1);
    expect(evaluationAudit[0]).toMatchObject({ action: 'CREATE', actor: president.user.id });
    const stateAudit = await prisma.auditLog.findMany({
      where: { entity: 'ImprovementAction', entityId: actionId },
    });
    expect(stateAudit).toHaveLength(1);
    expect(stateAudit[0]?.before).toMatchObject({ status: 'IMPLEMENTED' });
    expect(stateAudit[0]?.after).toMatchObject({ status: 'EVALUATED' });
  }, 5_000);

  it('answers 403 for the responsible: the owner does not evaluate their own action', async () => {
    const { teacher, actionId } = await createAction();

    const response = await evaluate(teacher.token, actionId);

    expect(response.status).toBe(403);
    const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
    expect(row.status).toBe('IMPLEMENTED');
    expect(await prisma.actionImpactEvaluation.count({ where: { actionId } })).toBe(0);
  }, 5_000);

  it.each([
    ['an actor with no roles', [] as string[]],
    ['a view-only administrator', ['ADMINISTRATOR']],
  ])(
    'answers 403 and audits the denial for %s',
    async (_label, roles) => {
      const { actionId } = await createAction();
      const actor = await createActor(roles);

      await expectForbiddenWithoutPermission({
        app,
        prisma,
        method: 'post',
        path: `/improvement-actions/${actionId}/impact-evaluation`,
        authHeader: actor.authHeader,
        actorId: actor.user.id,
        expectedPermission: 'accion_mejora.avanzar',
        body: BODY,
      });

      expect(await prisma.actionImpactEvaluation.count({ where: { actionId } })).toBe(0);
    },
    5_000,
  );

  it('answers 401 without a token', async () => {
    const response = await request(app)
      .post('/improvement-actions/action-1/impact-evaluation')
      .send(BODY);

    expect(response.status).toBe(401);
  }, 5_000);

  it.each([
    ['an empty body', {}],
    ['a blank assessment', { assessment: '   ' }],
    ['an assessment over the limit', { assessment: 'a'.repeat(2001) }],
    ['a non-string assessment', { assessment: 5 }],
    ['an unknown field', { ...BODY, status: 'EVALUATED' }],
  ])(
    'answers 400 and keeps the action implemented for %s',
    async (_label, body) => {
      const { actionId } = await createAction();
      const president = await createActor(['COMMITTEE_PRESIDENT']);

      const response = await evaluate(president.token, actionId, body);

      expect(response.status).toBe(400);
      const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
      expect(row.status).toBe('IMPLEMENTED');
    },
    5_000,
  );

  it('answers 400 for an identifier over the limit and for query parameters', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const longId = await evaluate(president.token, 'a'.repeat(65));
    const withQuery = await request(app)
      .post('/improvement-actions/action-1/impact-evaluation?force=true')
      .set('Authorization', `Bearer ${president.token}`)
      .send(BODY);

    expect(longId.status).toBe(400);
    expect(withQuery.status).toBe(400);
  }, 5_000);

  it('answers 404 for an unknown action', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await evaluate(president.token, 'missing-action');

    expect(response.status).toBe(404);
  }, 5_000);

  it('answers 409 for an action that is not implemented yet', async () => {
    const { actionId } = await createAction('IN_PROGRESS');
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await evaluate(president.token, actionId);

    expect(response.status).toBe(409);
    expect(await prisma.actionImpactEvaluation.count({ where: { actionId } })).toBe(0);
  }, 5_000);

  it('answers 409 for a second evaluation and audits only the first one', async () => {
    const { actionId } = await createAction();
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const first = await evaluate(president.token, actionId);
    const second = await evaluate(president.token, actionId);

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({
      error: {
        message: 'La acción de mejora ya tiene una evaluación del impacto registrada.',
      },
    });
    expect(await prisma.actionImpactEvaluation.count({ where: { actionId } })).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { entity: 'ImprovementAction', entityId: actionId } }),
    ).toBe(1);
  }, 5_000);

  it('lets exactly one of N concurrent evaluations win', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    for (let round = 0; round < ROUNDS; round += 1) {
      const { actionId } = await createAction();

      const responses = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => evaluate(president.token, actionId)),
      );

      expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
      expect(responses.filter((response) => response.status === 409)).toHaveLength(CONCURRENCY - 1);
      expect(await prisma.actionImpactEvaluation.count({ where: { actionId } })).toBe(1);
      expect(
        await prisma.auditLog.count({ where: { entity: 'ImprovementAction', entityId: actionId } }),
      ).toBe(1);
    }
  }, 15_000);

  it('reports the plan as closable only after its last action is evaluated (CA3)', async () => {
    const { scenario, planId, actionId } = await createAction();
    const secondActionId = await createImprovementActionFixture(
      prisma,
      scenario,
      2,
      {},
      { status: 'IMPLEMENTED', planId },
    );
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const readPlan = async () => {
      const response = await request(app)
        .get(`/improvement-plans/${planId}`)
        .set('Authorization', `Bearer ${president.token}`);
      expect(response.status).toBe(200);
      return improvementPlanDetailSchema.parse(response.body);
    };

    expect((await readPlan()).canClose).toBe(false);
    await evaluate(president.token, actionId);
    expect((await readPlan()).canClose).toBe(false);
    await evaluate(president.token, secondActionId);
    expect((await readPlan()).canClose).toBe(true);
  }, 5_000);
});
