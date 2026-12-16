import { minutesDtoSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import type { PrismaClient } from '../../../../shared/prisma/generated/client.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createClosedSurveyRow } from '../../../../test/factories/closed-surveys.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('Minutes routes (PostgreSQL real, HU-042, RF-042, RNF-009)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-minutes-routes',
  });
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
        emailSender: new InMemoryEmailSender(),
        fileStorage: new InMemoryFileStorage(),
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function createActaTemplate(db: PrismaClient = prisma, number = 1) {
    const template =
      (await db.template.findUnique({ where: { code: 'ACTA' } })) ??
      (await db.template.create({
        data: { code: 'ACTA', name: 'Acta de sesión', type: 'MINUTES' },
      }));
    await db.templateVersion.create({
      data: {
        templateId: template.id,
        number,
        status: 'PUBLISHED',
        content: '<p>Acta</p>',
        publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    });
  }

  /** Sesión con una encuesta cerrada y con resultado (lista para generar el acta). */
  async function createReadySession() {
    const fixture = await createSessionFixture(prisma);
    await createClosedSurveyRow(prisma, { sessionId: fixture.sessionId });
    return fixture;
  }

  /** Otra sesión del mismo proceso (mismo programa y año) con su encuesta cerrada. */
  async function createSiblingSession(processExecutionId: string, startTime: string) {
    const id = `fx-sibling-${startTime.replace(':', '')}-${Math.floor(Math.random() * 1e9)}`;
    await prisma.session.create({
      data: {
        id,
        stakeholderType: 'EMPLOYER',
        sessionDate: new Date('2026-12-10T00:00:00.000Z'),
        startTime,
        modality: 'IN_PERSON',
        createdBy: 'seed',
      },
    });
    await prisma.sessionExecution.create({
      data: { sessionId: id, processExecutionId, createdBy: 'seed' },
    });
    await createClosedSurveyRow(prisma, { sessionId: id });
    return id;
  }

  const generate = (token: string, sessionId: string) =>
    request(app).post(`/sessions/${sessionId}/minutes`).set('Authorization', `Bearer ${token}`);
  const read = (token: string, sessionId: string) =>
    request(app).get(`/sessions/${sessionId}/minutes`).set('Authorization', `Bearer ${token}`);

  describe('POST /sessions/:id/minutes', () => {
    it('returns 201 with a draft minutes, its contributions and an audit entry', async () => {
      await createActaTemplate();
      const { sessionId } = await createReadySession();
      const member = await createActor(['COMMITTEE_MEMBER']);

      const res = await generate(member.token, sessionId).send({});

      expect(res.status).toBe(201);
      expect(res.headers['cache-control']).toBe('no-store');
      const dto = minutesDtoSchema.parse(res.body);
      expect(dto).toMatchObject({
        sessionId,
        status: 'DRAFT',
        year: 2026,
        sequence: 1,
        createdById: member.user.id,
        correctedMinutesId: null,
        correctionReason: null,
        replacedByMinutesId: null,
        templateVersion: { number: 1, templateCode: 'ACTA' },
      });
      expect(dto.number).toMatch(/^AM-EPIS-\d+-01\/2026$/);
      expect(dto.updatedAt).toEqual(expect.any(String));
      expect(dto.contributionTargets).toEqual([]);
      expect(dto.contributions).toHaveLength(1);
      expect(dto.contributions[0]).toMatchObject({ kind: 'OPEN_QUESTION', order: 1 });
      expect(await prisma.minutesContribution.count({ where: { minutesId: dto.id } })).toBe(1);
      const audit = await prisma.auditLog.findMany({
        where: { entity: 'Minutes', entityId: dto.id },
      });
      expect(audit.map((entry) => entry.action)).toEqual(['CREATE']);
    }, 5_000);

    it('creates a draft without contributions when the session is valid but incomplete', async () => {
      await createActaTemplate();
      const fixture = await createSessionFixture(prisma);
      await createClosedSurveyRow(prisma, {
        sessionId: fixture.sessionId,
        payload: { items: [], openAnswers: [] },
        totalRespondents: 0,
      });
      const member = await createActor(['COMMITTEE_MEMBER']);

      const res = await generate(member.token, fixture.sessionId).send({});

      expect(res.status).toBe(201);
      expect(res.body.contributions).toEqual([]);
      expect(res.body.content.attendees).toEqual([]);
    }, 5_000);

    it('returns 409 when the session already has minutes and keeps the first one', async () => {
      await createActaTemplate();
      const { sessionId } = await createReadySession();
      const member = await createActor(['COMMITTEE_MEMBER']);
      const first = await generate(member.token, sessionId).send({});

      const second = await generate(member.token, sessionId).send({});

      expect(first.status).toBe(201);
      expect(second.status).toBe(409);
      expect(await prisma.minutes.count({ where: { sessionId } })).toBe(1);
      const sequence = await prisma.minutesSequence.findFirst({});
      expect(sequence?.lastNumber).toBe(1);
    }, 5_000);

    it('returns 409 when a survey is still open', async () => {
      await createActaTemplate();
      const fixture = await createSessionFixture(prisma);
      await createClosedSurveyRow(prisma, { sessionId: fixture.sessionId, status: 'PUBLISHED' });
      const member = await createActor(['COMMITTEE_MEMBER']);

      const res = await generate(member.token, fixture.sessionId).send({});

      expect(res.status).toBe(409);
      expect(await prisma.minutes.count()).toBe(0);
    }, 5_000);

    it('returns 409 when the session has no surveys', async () => {
      await createActaTemplate();
      const { sessionId } = await createSessionFixture(prisma);
      const member = await createActor(['COMMITTEE_MEMBER']);

      const res = await generate(member.token, sessionId).send({});

      expect(res.status).toBe(409);
    }, 5_000);

    it('returns 409 when the ACTA template has no published version', async () => {
      const { sessionId } = await createReadySession();
      const member = await createActor(['COMMITTEE_MEMBER']);

      const res = await generate(member.token, sessionId).send({});

      expect(res.status).toBe(409);
      expect(await prisma.minutes.count()).toBe(0);
    }, 5_000);

    it('returns 404 for an unknown session', async () => {
      await createActaTemplate();
      const member = await createActor(['COMMITTEE_MEMBER']);

      const res = await generate(member.token, 'no-such-session').send({});

      expect(res.status).toBe(404);
    }, 5_000);

    it('rejects unknown body fields, unknown query parameters and oversized ids with 400', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);

      const withBody = await generate(member.token, 'fx-sess-1').send({ status: 'SIGNED' });
      const withQuery = await request(app)
        .post('/sessions/fx-sess-1/minutes?force=true')
        .set('Authorization', `Bearer ${member.token}`)
        .send({});
      const withLongId = await generate(member.token, 'x'.repeat(300)).send({});

      expect(withBody.status).toBe(400);
      expect(withQuery.status).toBe(400);
      expect(withLongId.status).toBe(400);
    }, 5_000);

    it('returns 401 without a token', async () => {
      const res = await request(app).post('/sessions/fx-sess-1/minutes').send({});

      expect(res.status).toBe(401);
    }, 5_000);

    it('returns 403 for roles without acta.editar and leaves no trace', async () => {
      await createActaTemplate();
      const { sessionId } = await createReadySession();
      const teacher = await createActor(['TEACHER']);
      const director = await createActor(['PROGRAM_DIRECTOR']);

      const asTeacher = await generate(teacher.token, sessionId).send({});
      const asDirector = await generate(director.token, sessionId).send({});

      expect(asTeacher.status).toBe(403);
      expect(asDirector.status).toBe(403);
      expect(await prisma.minutes.count()).toBe(0);
      expect(await prisma.minutesSequence.count()).toBe(0);
    }, 5_000);

    it('lets exactly one of five simultaneous requests win, over three rounds', async () => {
      await createActaTemplate();
      const first = await createReadySession();
      const member = await createActor(['COMMITTEE_MEMBER']);
      const sessionIds = [
        first.sessionId,
        await createSiblingSession(first.processExecutionId, '11:00'),
        await createSiblingSession(first.processExecutionId, '12:00'),
      ];

      for (const sessionId of sessionIds) {
        const results = await Promise.all(
          Array.from({ length: 5 }, () => generate(member.token, sessionId).send({})),
        );
        const statuses = results.map((result) => result.status).sort();
        expect(statuses).toEqual([201, 409, 409, 409, 409]);
        expect(await prisma.minutes.count({ where: { sessionId } })).toBe(1);
      }

      const numbers = (await prisma.minutes.findMany({ orderBy: { sequence: 'asc' } })).map(
        (row) => row.sequence,
      );
      expect(numbers).toEqual([1, 2, 3]);
      const sequence = await prisma.minutesSequence.findFirst({});
      expect(sequence?.lastNumber).toBe(3);
      expect(await prisma.auditLog.count({ where: { entity: 'Minutes' } })).toBe(3);
    }, 20_000);

    it('marks surveys closed below the minimum as early close with 0, 1 and 3 responses', async () => {
      await createActaTemplate();
      const ready = await createReadySession();
      const member = await createActor(['COMMITTEE_MEMBER']);

      const closedZero = await prisma.survey.create({
        data: {
          sessionId: ready.sessionId,
          title: 'Encuesta sin respuestas',
          status: 'CLOSED',
          minParticipation: 3,
          closeReason: 'Ningún constituyente respondió en la ventana',
          createdBy: ready.actorId,
          closedAt: new Date('2026-12-10T11:00:00.000Z'),
          result: {
            create: {
              totalRespondents: 0,
              payload: {
                schemaVersion: 1,
                surveyId: 'unused',
                calculatedAt: '2026-12-10T11:00:00.000Z',
                totalRespondents: 0,
                minRequired: 3,
                minimumReached: false,
                parametersSnapshot: { minParticipation: 3, answered: 0 },
                items: [],
                openAnswers: [],
              },
            },
          },
        },
      });
      const closedOne = await prisma.survey.create({
        data: {
          sessionId: ready.sessionId,
          title: 'Encuesta con una respuesta',
          status: 'CLOSED',
          minParticipation: 3,
          closeReason: 'Cierre por fin de semestre',
          createdBy: ready.actorId,
          closedAt: new Date('2026-12-10T11:05:00.000Z'),
          result: {
            create: {
              totalRespondents: 1,
              payload: {
                schemaVersion: 1,
                surveyId: 'unused',
                calculatedAt: '2026-12-10T11:05:00.000Z',
                totalRespondents: 1,
                minRequired: 3,
                minimumReached: false,
                parametersSnapshot: { minParticipation: 3, answered: 1 },
                items: [],
                openAnswers: [],
              },
            },
          },
        },
      });
      const closedThree = await prisma.survey.create({
        data: {
          sessionId: ready.sessionId,
          title: 'Encuesta con mínimo completo',
          status: 'CLOSED',
          minParticipation: 3,
          closeReason: null,
          createdBy: ready.actorId,
          closedAt: new Date('2026-12-10T11:10:00.000Z'),
          result: {
            create: {
              totalRespondents: 3,
              payload: {
                schemaVersion: 1,
                surveyId: 'unused',
                calculatedAt: '2026-12-10T11:10:00.000Z',
                totalRespondents: 3,
                minRequired: 3,
                minimumReached: true,
                parametersSnapshot: { minParticipation: 3, answered: 3 },
                items: [],
                openAnswers: [],
              },
            },
          },
        },
      });

      const res = await generate(member.token, ready.sessionId).send({});
      expect(res.status).toBe(201);

      const results = (
        res.body as {
          content: {
            results: Array<{
              surveyId: string;
              totalRespondents: number;
              earlyClose?: { minRequired: number; reason: string | null };
            }>;
          };
        }
      ).content.results;

      expect(results.find((r) => r.surveyId === closedZero.id)?.earlyClose).toEqual({
        minRequired: 3,
        reason: 'Ningún constituyente respondió en la ventana',
      });
      expect(results.find((r) => r.surveyId === closedOne.id)?.earlyClose).toEqual({
        minRequired: 3,
        reason: 'Cierre por fin de semestre',
      });
      expect(results.find((r) => r.surveyId === closedThree.id)?.earlyClose).toBeUndefined();
    }, 5_000);
  });

  describe('GET /sessions/:id/minutes', () => {
    it('returns the minutes with the template version used', async () => {
      await createActaTemplate();
      const { sessionId } = await createReadySession();
      const member = await createActor(['COMMITTEE_MEMBER']);
      const created = await generate(member.token, sessionId).send({});
      // Una versión publicada después no cambia la que usó el acta (CA2, RN-004).
      await prisma.templateVersion.updateMany({
        where: { template: { code: 'ACTA' }, number: 1 },
        data: { status: 'OBSOLETE' },
      });
      await createActaTemplate(prisma, 2);

      const res = await read(member.token, sessionId);

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const dto = minutesDtoSchema.parse(res.body);
      expect(dto.id).toBe(created.body.id);
      expect(dto.templateVersion).toMatchObject({ number: 1, templateCode: 'ACTA' });
      expect(dto.status).toBe('DRAFT');
    }, 5_000);

    it('lets a read-only role consult the minutes', async () => {
      await createActaTemplate();
      const { sessionId } = await createReadySession();
      const member = await createActor(['COMMITTEE_MEMBER']);
      await generate(member.token, sessionId).send({});
      const director = await createActor(['PROGRAM_DIRECTOR']);

      const res = await read(director.token, sessionId);

      expect(res.status).toBe(200);
    }, 5_000);

    it('returns 404 when the session has no minutes or does not exist', async () => {
      const { sessionId } = await createSessionFixture(prisma);
      const member = await createActor(['COMMITTEE_MEMBER']);

      const withoutMinutes = await read(member.token, sessionId);
      const unknown = await read(member.token, 'no-such-session');

      expect(withoutMinutes.status).toBe(404);
      expect(unknown.status).toBe(404);
    }, 5_000);

    it('rejects unknown query parameters with 400', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);

      const res = await request(app)
        .get('/sessions/fx-sess-1/minutes?include=all')
        .set('Authorization', `Bearer ${member.token}`);

      expect(res.status).toBe(400);
    }, 5_000);

    it('returns 401 without a token and 403 without acta.ver', async () => {
      const { sessionId } = await createSessionFixture(prisma);
      const teacher = await createActor(['TEACHER']);

      const anonymous = await request(app).get(`/sessions/${sessionId}/minutes`);
      const forbidden = await read(teacher.token, sessionId);

      expect(anonymous.status).toBe(401);
      expect(forbidden.status).toBe(403);
    }, 5_000);
  });
});
