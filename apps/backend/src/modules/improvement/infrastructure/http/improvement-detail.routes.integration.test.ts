import { improvementActionDetailSchema } from '@sigoa/shared';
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
import { createMinutesRow } from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /improvement-actions/:id (PostgreSQL real, HU-066, INC-2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-detail-http',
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

  const detail = (token: string, actionId: string) =>
    request(app).get(`/improvement-actions/${actionId}`).set('Authorization', `Bearer ${token}`);

  async function createAction(status: 'APPROVED' | 'IN_PROGRESS' | 'IMPLEMENTED' = 'IN_PROGRESS') {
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

  async function addFollowUp(actionId: string, progressPercent: number, createdAt: Date) {
    await prisma.actionFollowUp.create({
      data: {
        actionId,
        progressPercent,
        comment: `Avance al ${progressPercent} %`,
        createdBy: 'seed',
        createdAt,
        evidences: {
          create: [{ url: `https://example.com/${progressPercent}`, description: 'Evidencia' }],
        },
      },
    });
  }

  it('returns the action with its follow-ups, newest first, to the responsible', async () => {
    const { teacher, actionId } = await createAction();
    await addFollowUp(actionId, 20, new Date('2027-04-10T10:00:00.000Z'));
    await addFollowUp(actionId, 70, new Date('2027-04-25T10:00:00.000Z'));

    const response = await detail(teacher.token, actionId);

    expect(response.status).toBe(200);
    const dto = improvementActionDetailSchema.parse(response.body);
    expect(dto).toMatchObject({ id: actionId, status: 'IN_PROGRESS' });
    expect(dto.startedAt).not.toBeNull();
    expect(dto.followUps.map((item) => item.progressPercent)).toEqual([70, 20]);
    expect(dto.followUps[0]?.evidences).toEqual([
      { url: 'https://example.com/70', description: 'Evidencia' },
    ]);
  }, 5_000);

  it('returns an empty history and a null start date for an action that was not started', async () => {
    const { teacher, actionId } = await createAction('APPROVED');

    const response = await detail(teacher.token, actionId);

    expect(response.status).toBe(200);
    expect(improvementActionDetailSchema.parse(response.body)).toMatchObject({
      status: 'APPROVED',
      startedAt: null,
      followUps: [],
    });
  }, 5_000);

  it('returns the report and the impact evaluation once registered (INC-2)', async () => {
    const { teacher, actionId } = await createAction('IMPLEMENTED');
    await prisma.actionReport.create({
      data: {
        actionId,
        summary: 'Se actualizó el sílabo',
        results: 'Cobertura del 100 %',
        createdBy: 'seed',
        evidences: {
          create: [{ url: 'https://example.com/informe', description: 'Informe final' }],
        },
      },
    });
    await prisma.actionImpactEvaluation.create({
      data: { actionId, assessment: 'El indicador mejoró', createdBy: 'seed' },
    });

    const response = await detail(teacher.token, actionId);

    expect(response.status).toBe(200);
    const dto = improvementActionDetailSchema.parse(response.body);
    expect(dto.report).toMatchObject({
      actionId,
      summary: 'Se actualizó el sílabo',
      evidences: [{ url: 'https://example.com/informe', description: 'Informe final' }],
    });
    expect(dto.impactEvaluation).toMatchObject({ actionId, assessment: 'El indicador mejoró' });
  }, 5_000);

  it('returns a null report and a null evaluation for an action without them (INC-2)', async () => {
    const { teacher, actionId } = await createAction('IN_PROGRESS');

    const response = await detail(teacher.token, actionId);

    expect(response.status).toBe(200);
    expect(improvementActionDetailSchema.parse(response.body)).toMatchObject({
      report: null,
      impactEvaluation: null,
    });
  }, 5_000);

  it.each([['COMMITTEE_PRESIDENT'], ['ADMINISTRATOR'], ['PROGRAM_DIRECTOR']])(
    'lets %s read the action of any responsible with global scope',
    async (role) => {
      const { actionId } = await createAction();
      const reader = await createActor([role]);

      const response = await detail(reader.token, actionId);

      expect(response.status).toBe(200);
    },
    5_000,
  );

  it('answers 403 for an action of another responsible', async () => {
    const { actionId } = await createAction();
    const stranger = await createActor(['TEACHER']);

    const response = await detail(stranger.token, actionId);

    expect(response.status).toBe(403);
    expect(JSON.stringify(response.body)).not.toContain('Reforzar');
  }, 5_000);

  it('answers 403 and audits the denial for an actor with no roles', async () => {
    const { actionId } = await createAction();
    const actor = await createActor([]);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: `/improvement-actions/${actionId}`,
      authHeader: actor.authHeader,
      actorId: actor.user.id,
      expectedPermission: 'accion_mejora.ver',
    });
  }, 5_000);

  it('answers 401 without a token', async () => {
    const response = await request(app).get('/improvement-actions/action-1');

    expect(response.status).toBe(401);
  }, 5_000);

  it('answers 400 for an identifier over the limit and for query parameters', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const longId = await detail(president.token, 'a'.repeat(65));
    const withQuery = await request(app)
      .get('/improvement-actions/action-1?expand=all')
      .set('Authorization', `Bearer ${president.token}`);

    expect(longId.status).toBe(400);
    expect(withQuery.status).toBe(400);
  }, 5_000);

  it('answers 404 for an unknown action when the actor has global scope', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await detail(president.token, 'missing-action');

    expect(response.status).toBe(404);
  }, 5_000);

  it('returns signed and voided origin minutes without exposing personal data (INC-3)', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const { sessionId } = await createSessionFixture(prisma);
    const signedMinutes = await createMinutesRow(prisma, {
      sessionId,
      programId: scenario.programId,
      year: 2026,
      sequence: 2,
      status: 'SIGNED',
    });
    const voidedMinutes = await createMinutesRow(prisma, {
      sessionId,
      programId: scenario.programId,
      year: 2026,
      sequence: 1,
      status: 'VOIDED',
    });

    const fromSignedId = await createImprovementActionFixture(prisma, scenario, 10, {
      source: { type: 'MINUTES', minutesId: signedMinutes.id },
    });
    const fromVoidedId = await createImprovementActionFixture(prisma, scenario, 11, {
      source: { type: 'MINUTES', minutesId: voidedMinutes.id },
    });

    const signedRes = await detail(president.token, fromSignedId);
    const voidedRes = await detail(president.token, fromVoidedId);

    expect(signedRes.status).toBe(200);
    expect(improvementActionDetailSchema.parse(signedRes.body).source).toEqual({
      type: 'MINUTES',
      attributeResult: null,
      minutes: {
        id: signedMinutes.id,
        sessionId,
        number: expect.stringMatching(/-0?2\/2026$/),
        status: 'SIGNED',
        replacedByNumber: null,
      },
    });
    expect(voidedRes.status).toBe(200);
    expect(improvementActionDetailSchema.parse(voidedRes.body).source).toEqual({
      type: 'MINUTES',
      attributeResult: null,
      minutes: {
        id: voidedMinutes.id,
        sessionId,
        number: expect.stringMatching(/-0?1\/2026$/),
        status: 'VOIDED',
        replacedByNumber: null,
      },
    });
  }, 5_000);

  it('returns the replacing minutes number only for a voided origin (INC-4)', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const { sessionId } = await createSessionFixture(prisma);

    const voidedWithActive = await createMinutesRow(prisma, {
      sessionId,
      programId: scenario.programId,
      year: 2026,
      sequence: 10,
      status: 'VOIDED',
    });
    await createMinutesRow(prisma, {
      sessionId,
      programId: scenario.programId,
      year: 2026,
      sequence: 11,
      status: 'SIGNED',
      correctedMinutesId: voidedWithActive.id,
    });

    const voidedWithVoidedReplacement = await createMinutesRow(prisma, {
      sessionId,
      programId: scenario.programId,
      year: 2026,
      sequence: 12,
      status: 'VOIDED',
    });
    await createMinutesRow(prisma, {
      sessionId,
      programId: scenario.programId,
      year: 2026,
      sequence: 13,
      status: 'VOIDED',
      correctedMinutesId: voidedWithVoidedReplacement.id,
    });

    const actionWithReplacementId = await createImprovementActionFixture(prisma, scenario, 20, {
      source: { type: 'MINUTES', minutesId: voidedWithActive.id },
    });
    const actionWithVoidedReplacementId = await createImprovementActionFixture(
      prisma,
      scenario,
      21,
      {
        source: { type: 'MINUTES', minutesId: voidedWithVoidedReplacement.id },
      },
    );

    const withReplacementRes = await detail(president.token, actionWithReplacementId);
    const withVoidedReplacementRes = await detail(president.token, actionWithVoidedReplacementId);

    expect(withReplacementRes.status).toBe(200);
    expect(improvementActionDetailSchema.parse(withReplacementRes.body).source.minutes).toEqual({
      id: voidedWithActive.id,
      sessionId,
      number: expect.stringMatching(/-10\/2026$/),
      status: 'VOIDED',
      replacedByNumber: expect.stringMatching(/-11\/2026$/),
    });

    expect(withVoidedReplacementRes.status).toBe(200);
    expect(
      improvementActionDetailSchema.parse(withVoidedReplacementRes.body).source.minutes,
    ).toEqual({
      id: voidedWithVoidedReplacement.id,
      sessionId,
      number: expect.stringMatching(/-12\/2026$/),
      status: 'VOIDED',
      replacedByNumber: null,
    });
  }, 5_000);
});
