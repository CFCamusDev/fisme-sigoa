import { createHash } from 'node:crypto';
import { sessionLinkResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const URL_PREFIX = 'http://localhost:5173/encuesta/sesion/';

function hashOfUrl(url: string): string {
  const token = url.slice(URL_PREFIX.length);
  return createHash('sha256').update(token).digest('hex');
}

describe('POST /surveys/:id/session-link (PostgreSQL real, HU-037, T-037-09, CA1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-surveys-session-link',
  });

  const emailSender = new InMemoryEmailSender();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        dbProvider: uow,
        env,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    emailSender.clear();
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const postLink = (surveyId: string, token: string) =>
    request(app).post(`/surveys/${surveyId}/session-link`).set('Authorization', `Bearer ${token}`);

  async function seedSurvey(status: 'DRAFT' | 'PUBLISHED' | 'CLOSED' = 'PUBLISHED') {
    await prisma.session.create({
      data: {
        id: 'sess-1',
        stakeholderType: 'EMPLOYER',
        sessionDate: new Date('2026-11-25T00:00:00.000Z'),
        startTime: '10:00',
        modality: 'IN_PERSON',
        createdBy: 'seed',
      },
    });
    await prisma.survey.create({
      data: {
        id: 'survey-1',
        sessionId: 'sess-1',
        title: 'Encuesta con enlace',
        status,
        minParticipation: 3,
        createdBy: 'seed',
      },
    });
  }

  it('enables the link, returns the url once and stores only the hash', async () => {
    await seedSurvey();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await postLink('survey-1', member.token).send({ enabled: true });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = sessionLinkResponseSchema.parse(response.body);
    expect(parsed.active).toBe(true);
    expect(parsed.url?.startsWith(URL_PREFIX)).toBe(true);

    const link = await prisma.surveySessionLink.findUnique({ where: { surveyId: 'survey-1' } });
    expect(link?.tokenHash).toBe(hashOfUrl(parsed.url as string));
    expect(JSON.stringify(link)).not.toContain((parsed.url as string).slice(URL_PREFIX.length));

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'Survey', entityId: 'survey-1', action: 'UPDATE' },
    });
    expect(audit?.before).toEqual({ sessionLinkActive: false });
    expect(audit?.after).toEqual({ sessionLinkActive: true });
    expect(JSON.stringify({ before: audit?.before, after: audit?.after })).not.toContain(
      (parsed.url as string).slice(URL_PREFIX.length),
    );
  }, 5_000);

  it('regenerates the link so the previous token stops matching', async () => {
    await seedSurvey();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const first = sessionLinkResponseSchema.parse(
      (await postLink('survey-1', member.token).send({ enabled: true })).body,
    );
    const second = sessionLinkResponseSchema.parse(
      (await postLink('survey-1', member.token).send({ enabled: true })).body,
    );

    expect(second.url).not.toBe(first.url);
    const link = await prisma.surveySessionLink.findUnique({ where: { surveyId: 'survey-1' } });
    expect(link?.tokenHash).toBe(hashOfUrl(second.url as string));
    expect(link?.tokenHash).not.toBe(hashOfUrl(first.url as string));
  }, 5_000);

  it('deactivates the link and reflects the state in the session survey list', async () => {
    await seedSurvey();
    const member = await createActor(['COMMITTEE_MEMBER']);
    await postLink('survey-1', member.token).send({ enabled: true });

    const activeList = await request(app)
      .get('/sessions/sess-1/surveys')
      .set('Authorization', `Bearer ${member.token}`);
    expect(activeList.status).toBe(200);
    expect(activeList.body.items[0].sessionLinkActive).toBe(true);

    const response = await postLink('survey-1', member.token).send({ enabled: false });
    expect(response.status).toBe(200);
    expect(sessionLinkResponseSchema.parse(response.body)).toEqual({
      surveyId: 'survey-1',
      active: false,
      url: null,
    });

    const link = await prisma.surveySessionLink.findUnique({ where: { surveyId: 'survey-1' } });
    expect(link?.tokenHash).toBeNull();

    const inactiveList = await request(app)
      .get('/sessions/sess-1/surveys')
      .set('Authorization', `Bearer ${member.token}`);
    expect(inactiveList.body.items[0].sessionLinkActive).toBe(false);
  }, 5_000);

  it('accepts deactivating a survey that never had a link without auditing', async () => {
    await seedSurvey();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await postLink('survey-1', member.token).send({ enabled: false });

    expect(response.status).toBe(200);
    expect(response.body.active).toBe(false);
    expect(await prisma.auditLog.count({ where: { entityId: 'survey-1', action: 'UPDATE' } })).toBe(
      0,
    );
  }, 5_000);

  it('returns 400 for a missing, mistyped or unknown body and an overly long id', async () => {
    await seedSurvey();
    const member = await createActor(['COMMITTEE_MEMBER']);

    expect((await postLink('survey-1', member.token).send({})).status).toBe(400);
    expect((await postLink('survey-1', member.token).send({ enabled: 'true' })).status).toBe(400);
    expect(
      (await postLink('survey-1', member.token).send({ enabled: true, extra: 1 })).status,
    ).toBe(400);
    expect((await postLink('s'.repeat(300), member.token).send({ enabled: true })).status).toBe(
      400,
    );
  }, 5_000);

  it('returns 401 when unauthenticated and 403 without encuesta.publicar', async () => {
    await seedSurvey();
    const withoutPermission = await createActor([]);

    const unauth = await request(app)
      .post('/surveys/survey-1/session-link')
      .send({ enabled: true });
    expect(unauth.status).toBe(401);

    const forbidden = await postLink('survey-1', withoutPermission.token).send({ enabled: true });
    expect(forbidden.status).toBe(403);
    expect(await prisma.surveySessionLink.count()).toBe(0);
  }, 5_000);

  it('returns 404 when the survey does not exist', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await postLink('survey-inexistente', member.token).send({ enabled: true });

    expect(response.status).toBe(404);
  }, 5_000);

  it.each(['DRAFT', 'CLOSED'] as const)(
    'returns 409 when enabling the link of a %s survey',
    async (status) => {
      await seedSurvey(status);
      const member = await createActor(['COMMITTEE_MEMBER']);

      const response = await postLink('survey-1', member.token).send({ enabled: true });

      expect(response.status).toBe(409);
      expect(await prisma.surveySessionLink.count()).toBe(0);
    },
    5_000,
  );

  it('leaves exactly one valid token when activated concurrently', async () => {
    await seedSurvey();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => postLink('survey-1', member.token).send({ enabled: true })),
    );

    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
    const hashes = responses.map((response) =>
      hashOfUrl(sessionLinkResponseSchema.parse(response.body).url as string),
    );
    const link = await prisma.surveySessionLink.findUnique({ where: { surveyId: 'survey-1' } });
    expect(link?.tokenHash).not.toBeNull();
    expect(hashes.filter((hash) => hash === link?.tokenHash)).toHaveLength(1);
    expect(await prisma.surveySessionLink.count()).toBe(1);
  }, 5_000);

  it('ends in a consistent state when a deactivation races an activation', async () => {
    await seedSurvey();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const responses = await Promise.all([
      postLink('survey-1', member.token).send({ enabled: true }),
      postLink('survey-1', member.token).send({ enabled: false }),
      postLink('survey-1', member.token).send({ enabled: true }),
      postLink('survey-1', member.token).send({ enabled: false }),
    ]);

    expect(responses.every((response) => response.status === 200)).toBe(true);
    const activeHashes = responses
      .map((response) => sessionLinkResponseSchema.parse(response.body))
      .filter((body) => body.active)
      .map((body) => hashOfUrl(body.url as string));
    const link = await prisma.surveySessionLink.findUnique({ where: { surveyId: 'survey-1' } });

    if (link?.tokenHash === null) {
      expect(link.disabledAt).not.toBeNull();
    } else {
      expect(activeHashes.filter((hash) => hash === link?.tokenHash)).toHaveLength(1);
    }
    expect(await prisma.surveySessionLink.count()).toBe(1);
  }, 5_000);
});
