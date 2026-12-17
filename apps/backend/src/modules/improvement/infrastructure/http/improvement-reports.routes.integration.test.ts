import { registerActionReportResponseSchema } from '@sigoa/shared';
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

describe('POST /improvement-actions/:id/report (PostgreSQL real, HU-067, T-067-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-report-http',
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

  const BODY = {
    summary: 'Se actualizó el sílabo y se dictó el taller.',
    results: 'Cobertura del 100 % de las unidades.',
    evidences: [{ url: 'https://example.com/informe', description: 'Informe final' }],
  };

  const report = (token: string, actionId: string, body: unknown = BODY) =>
    request(app)
      .post(`/improvement-actions/${actionId}/report`)
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);

  /** Docente responsable y su acción En ejecución dentro de un plan En seguimiento. */
  async function createInProgressAction(
    status: 'IN_PROGRESS' | 'APPROVED' | 'IMPLEMENTED' = 'IN_PROGRESS',
  ) {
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
    return { teacher, actionId };
  }

  it('registers the report of the responsible, implements the action and audits both (CA1)', async () => {
    const { teacher, actionId } = await createInProgressAction();

    const response = await report(teacher.token, actionId);

    expect(response.status).toBe(201);
    const dto = registerActionReportResponseSchema.parse(response.body);
    expect(dto.action).toMatchObject({ id: actionId, status: 'IMPLEMENTED' });
    expect(dto.report).toMatchObject({
      actionId,
      summary: BODY.summary,
      createdBy: teacher.user.id,
      evidences: BODY.evidences,
    });
    const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
    expect(row.status).toBe('IMPLEMENTED');
    expect(row.startedAt).not.toBeNull();
    expect(await prisma.actionReport.count({ where: { actionId } })).toBe(1);
    const reportAudit = await prisma.auditLog.findMany({
      where: { entity: 'ActionReport', entityId: dto.report.id },
    });
    expect(reportAudit).toHaveLength(1);
    expect(reportAudit[0]).toMatchObject({ action: 'CREATE', actor: teacher.user.id });
    const stateAudit = await prisma.auditLog.findMany({
      where: { entity: 'ImprovementAction', entityId: actionId },
    });
    expect(stateAudit).toHaveLength(1);
    expect(stateAudit[0]?.before).toMatchObject({ status: 'IN_PROGRESS' });
    expect(stateAudit[0]?.after).toMatchObject({ status: 'IMPLEMENTED' });
  }, 5_000);

  it('lets the committee register the report of another responsible with global scope', async () => {
    const { actionId } = await createInProgressAction();
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await report(president.token, actionId);

    expect(response.status).toBe(201);
  }, 5_000);

  it('answers 403 for an action of another responsible and changes nothing', async () => {
    const { actionId } = await createInProgressAction();
    const stranger = await createActor(['TEACHER']);

    const response = await report(stranger.token, actionId);

    expect(response.status).toBe(403);
    const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
    expect(row.status).toBe('IN_PROGRESS');
    expect(await prisma.actionReport.count({ where: { actionId } })).toBe(0);
  }, 5_000);

  it.each([
    ['an actor with no roles', [] as string[]],
    ['a view-only administrator', ['ADMINISTRATOR']],
  ])(
    'answers 403 and audits the denial for %s',
    async (_label, roles) => {
      const { actionId } = await createInProgressAction();
      const actor = await createActor(roles);

      await expectForbiddenWithoutPermission({
        app,
        prisma,
        method: 'post',
        path: `/improvement-actions/${actionId}/report`,
        authHeader: actor.authHeader,
        actorId: actor.user.id,
        expectedPermission: 'accion_mejora.avanzar',
        body: BODY,
      });

      expect(await prisma.actionReport.count({ where: { actionId } })).toBe(0);
    },
    5_000,
  );

  it('answers 401 without a token', async () => {
    const response = await request(app).post('/improvement-actions/action-1/report').send(BODY);

    expect(response.status).toBe(401);
  }, 5_000);

  const sixEvidences = Array.from({ length: 6 }, (_, index) => ({
    url: `https://example.com/${index}`,
    description: 'Evidencia',
  }));

  it.each([
    ['an empty body', {}],
    ['a blank summary', { ...BODY, summary: '   ' }],
    ['a summary over the limit', { ...BODY, summary: 'a'.repeat(2001) }],
    ['results over the limit', { ...BODY, results: 'a'.repeat(2001) }],
    ['no evidences', { ...BODY, evidences: [] }],
    ['six evidences', { ...BODY, evidences: sixEvidences }],
    [
      'an http link',
      { ...BODY, evidences: [{ url: 'http://example.com/a', description: 'Evidencia' }] },
    ],
    [
      'a javascript link',
      { ...BODY, evidences: [{ url: 'javascript:alert(1)', description: 'Evidencia' }] },
    ],
    ['an unknown field', { ...BODY, status: 'EVALUATED' }],
  ])(
    'answers 400 and keeps the action in progress for %s',
    async (_label, body) => {
      const { teacher, actionId } = await createInProgressAction();

      const response = await report(teacher.token, actionId, body);

      expect(response.status).toBe(400);
      const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
      expect(row.status).toBe('IN_PROGRESS');
      expect(await prisma.actionReport.count({ where: { actionId } })).toBe(0);
    },
    5_000,
  );

  it('answers 400 for an identifier over the limit and for query parameters', async () => {
    const teacher = await createActor(['TEACHER']);

    const longId = await report(teacher.token, 'a'.repeat(65));
    const withQuery = await request(app)
      .post('/improvement-actions/action-1/report?force=true')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send(BODY);

    expect(longId.status).toBe(400);
    expect(withQuery.status).toBe(400);
  }, 5_000);

  it('answers 404 for an unknown action when the actor has global scope', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await report(president.token, 'missing-action');

    expect(response.status).toBe(404);
  }, 5_000);

  it('answers 409 for an action that is not in progress', async () => {
    const { teacher, actionId } = await createInProgressAction('APPROVED');

    const response = await report(teacher.token, actionId);

    expect(response.status).toBe(409);
    expect(await prisma.actionReport.count({ where: { actionId } })).toBe(0);
  }, 5_000);

  it('answers 409 for a second report and audits only the first one', async () => {
    const { teacher, actionId } = await createInProgressAction();

    const first = await report(teacher.token, actionId);
    const second = await report(teacher.token, actionId);

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body).toMatchObject({
      error: { message: 'La acción de mejora ya tiene un informe registrado.' },
    });
    expect(await prisma.actionReport.count({ where: { actionId } })).toBe(1);
    expect(
      await prisma.auditLog.count({ where: { entity: 'ImprovementAction', entityId: actionId } }),
    ).toBe(1);
  }, 5_000);

  it('lets exactly one of N concurrent reports win', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { teacher, actionId } = await createInProgressAction();

      const responses = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => report(teacher.token, actionId)),
      );

      expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
      expect(responses.filter((response) => response.status === 409)).toHaveLength(CONCURRENCY - 1);
      expect(await prisma.actionReport.count({ where: { actionId } })).toBe(1);
      expect(
        await prisma.auditLog.count({ where: { entity: 'ActionReport', action: 'CREATE' } }),
      ).toBe(round + 1);
    }
  }, 15_000);
});
