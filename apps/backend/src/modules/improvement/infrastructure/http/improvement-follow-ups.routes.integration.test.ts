import { actionFollowUpSchema } from '@sigoa/shared';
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

describe('POST /improvement-actions/:id/follow-ups (PostgreSQL real, HU-066, T-066-17)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-follow-ups-http',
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

  async function createInProgressAction(status: 'APPROVED' | 'IN_PROGRESS' = 'IN_PROGRESS') {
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
    return { teacher, scenario, actionId };
  }

  const followUp = (token: string, actionId: string, body: unknown = validBody()) =>
    request(app)
      .post(`/improvement-actions/${actionId}/follow-ups`)
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);

  function validBody(overrides: Record<string, unknown> = {}) {
    return {
      progressPercent: 40,
      comment: 'Se actualizó el sílabo del curso.',
      evidences: [
        { url: 'https://example.com/silabo-2027', description: 'Sílabo actualizado' },
        { url: 'https://example.com/acta-2027', description: 'Acta de reunión' },
      ],
      ...overrides,
    };
  }

  it('registers a follow-up with evidence and lists it in the action history (CA2)', async () => {
    const { teacher, actionId } = await createInProgressAction();

    const response = await followUp(teacher.token, actionId);

    expect(response.status).toBe(201);
    const dto = actionFollowUpSchema.parse(response.body);
    expect(dto).toMatchObject({
      actionId,
      progressPercent: 40,
      comment: 'Se actualizó el sílabo del curso.',
      createdBy: teacher.user.id,
    });
    expect(dto.evidences).toHaveLength(2);
    const stored = await prisma.actionFollowUp.findUniqueOrThrow({
      where: { id: dto.id },
      include: { evidences: true },
    });
    expect(stored.evidences).toHaveLength(2);
    const audit = await prisma.auditLog.findMany({
      where: { entity: 'ActionFollowUp', entityId: dto.id },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: 'CREATE', actor: teacher.user.id, before: null });
    const detail = await request(app)
      .get(`/improvement-actions/${actionId}`)
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.followUps.map((item: { id: string }) => item.id)).toEqual([dto.id]);
  }, 5_000);

  it('accepts a follow-up with the minimum valid values (zero progress, one evidence)', async () => {
    const { teacher, actionId } = await createInProgressAction();

    const response = await followUp(
      teacher.token,
      actionId,
      validBody({
        progressPercent: 0,
        comment: 'x',
        evidences: [{ url: 'https://example.com/a', description: 'x' }],
      }),
    );

    expect(response.status).toBe(201);
    expect(actionFollowUpSchema.parse(response.body).progressPercent).toBe(0);
  }, 5_000);

  it('keeps every follow-up: two registrations add two entries and never overwrite', async () => {
    const { teacher, actionId } = await createInProgressAction();

    await followUp(teacher.token, actionId, validBody({ progressPercent: 20 }));
    await followUp(teacher.token, actionId, validBody({ progressPercent: 10 }));

    expect(await prisma.actionFollowUp.count({ where: { actionId } })).toBe(2);
  }, 5_000);

  it('lets the committee register a follow-up on an action of another responsible', async () => {
    const { actionId } = await createInProgressAction();
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await followUp(president.token, actionId);

    expect(response.status).toBe(201);
  }, 5_000);

  it('answers 403 for an action of another responsible and stores nothing', async () => {
    const { actionId } = await createInProgressAction();
    const stranger = await createActor(['TEACHER']);

    const response = await followUp(stranger.token, actionId);

    expect(response.status).toBe(403);
    expect(await prisma.actionFollowUp.count({ where: { actionId } })).toBe(0);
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
        path: `/improvement-actions/${actionId}/follow-ups`,
        authHeader: actor.authHeader,
        actorId: actor.user.id,
        expectedPermission: 'accion_mejora.avanzar',
        body: validBody(),
      });

      expect(await prisma.actionFollowUp.count({ where: { actionId } })).toBe(0);
    },
    5_000,
  );

  it('answers 401 without a token', async () => {
    const response = await request(app).post('/improvement-actions/action-1/follow-ups').send({});

    expect(response.status).toBe(401);
  }, 5_000);

  it.each([
    ['progress above 100', { progressPercent: 101 }],
    ['negative progress', { progressPercent: -1 }],
    ['fractional progress', { progressPercent: 10.5 }],
    ['progress sent as text', { progressPercent: '40' }],
    ['a blank comment', { comment: '   ' }],
    ['a comment over the limit', { comment: 'a'.repeat(2001) }],
    ['no evidences', { evidences: [] }],
    [
      'six evidences',
      {
        evidences: Array.from({ length: 6 }, (_, index) => ({
          url: `https://example.com/${index}`,
          description: 'Evidencia',
        })),
      },
    ],
    ['an http link', { evidences: [{ url: 'http://example.com/a', description: 'x' }] }],
    ['a javascript link', { evidences: [{ url: 'javascript:alert(1)', description: 'x' }] }],
    [
      'a link over the limit',
      { evidences: [{ url: `https://example.com/${'a'.repeat(500)}`, description: 'x' }] },
    ],
    [
      'a blank evidence description',
      { evidences: [{ url: 'https://example.com/a', description: ' ' }] },
    ],
    [
      'an unknown evidence field',
      { evidences: [{ url: 'https://example.com/a', description: 'x', kind: 'file' }] },
    ],
    ['an unknown field', { author: 'otro' }],
  ])(
    'answers 400 and stores nothing for %s',
    async (_label, override) => {
      const { teacher, actionId } = await createInProgressAction();

      const response = await followUp(teacher.token, actionId, validBody(override));

      expect(response.status).toBe(400);
      expect(await prisma.actionFollowUp.count({ where: { actionId } })).toBe(0);
      expect(await prisma.auditLog.count({ where: { entity: 'ActionFollowUp' } })).toBe(0);
    },
    5_000,
  );

  it('answers 400 for an identifier over the limit and for query parameters', async () => {
    const teacher = await createActor(['TEACHER']);

    const longId = await followUp(teacher.token, 'a'.repeat(65));
    const withQuery = await request(app)
      .post('/improvement-actions/action-1/follow-ups?force=true')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send(validBody());

    expect(longId.status).toBe(400);
    expect(withQuery.status).toBe(400);
  }, 5_000);

  it('answers 404 for an unknown action when the actor has global scope', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await followUp(president.token, 'missing-action');

    expect(response.status).toBe(404);
  }, 5_000);

  it('rejects a follow-up when the action is not in progress', async () => {
    const { teacher, actionId } = await createInProgressAction('APPROVED');

    const response = await followUp(teacher.token, actionId);

    expect(response.status).toBe(409);
    expect(await prisma.actionFollowUp.count({ where: { actionId } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { entity: 'ActionFollowUp' } })).toBe(0);
  }, 5_000);
});
