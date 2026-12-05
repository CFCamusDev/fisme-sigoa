import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createClosedSurveyRow } from '../../../../test/factories/closed-surveys.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const COVERED_CONTENT_OPERATIONS = new Set([
  'POST /process-executions/{id}/schedule/propose',
  'PUT /process-executions/{id}/schedule',
  'PATCH /schedule-activities/{id}/status',
  'POST /sessions',
  'PATCH /sessions/{id}',
  'PUT /sessions/{id}/attendees',
  'POST /sessions/{id}/surveys',
  'POST /sessions/{id}/evidences',
  'POST /sessions/{id}/evidences/links',
  'POST /sessions/{id}/minutes',
  'POST /minutes/{id}/review',
  'POST /minutes/{id}/return',
  'POST /minutes/{id}/sign',
  'POST /minutes/{id}/correct',
]);

const EXEMPT_OPERATIONS: ReadonlyMap<string, string> = new Map([
  ['POST /process-executions', 'Crea una ejecución nueva (siempre inicia en PLANNED)'],
  ['POST /process-executions/{id}/advance', 'Transición de estado con su propia máquina'],
  ['POST /process-executions/{id}/close', 'Transición de cierre hacia CLOSED'],
  ['POST /process-executions/{id}/void', 'Transición de anulación hacia VOIDED'],
  [
    'POST /sessions/{id}/convocations',
    'Envía avisos por correo y registra el lote; no cambia el contenido de la sesión ni de la ejecución (HU-083)',
  ],
  [
    'POST /sessions/{id}/convocations/retry',
    'Reenvía avisos fallidos del lote existente; no cambia el contenido de la sesión ni de la ejecución (HU-083)',
  ],
]);

describe('Execution content immutability (PostgreSQL real, HU-030, T-030-10)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-execution-immutability',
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

  async function seedFrozenExecutionWithContent(status: 'CLOSED' | 'VOIDED') {
    const executionId = `exec-${status.toLowerCase()}`;
    const activityId = `act-${status.toLowerCase()}`;
    const sessionId = `sess-${status.toLowerCase()}`;

    await prisma.program.create({
      data: {
        id: `prog-${executionId}`,
        code: `EPIS-${executionId}`,
        name: 'Ingeniería de Sistemas',
        faculty: 'FISME',
      },
    });
    await prisma.catalogVersion.create({
      data: {
        id: `cv-${executionId}`,
        programId: `prog-${executionId}`,
        number: 1,
        status: 'APPROVED',
      },
    });
    await prisma.processExecution.create({
      data: {
        id: executionId,
        programId: `prog-${executionId}`,
        type: 'P611',
        name: `Ejecución ${status}`,
        year: 2027,
        catalogVersionId: `cv-${executionId}`,
        status,
        voidReason: status === 'VOIDED' ? 'Motivo previo' : null,
        createdBy: 'user-1',
      },
    });
    await prisma.scheduleActivity.create({
      data: {
        id: activityId,
        processExecutionId: executionId,
        number: 1,
        activity: 'Actividad original',
        responsible: 'Presidente',
        status: 'PENDING',
        createdBy: 'user-1',
      },
    });
    await prisma.session.create({
      data: {
        id: sessionId,
        stakeholderType: 'GRADUATE',
        sessionDate: new Date('2027-04-10T00:00:00.000Z'),
        startTime: '10:00',
        modality: 'VIRTUAL',
        meetingUrl: 'https://meet.example.test/original',
        recordingUrl: 'https://meet.example.test/recording',
        createdBy: 'user-1',
        executions: {
          create: {
            processExecutionId: executionId,
            createdBy: 'user-1',
          },
        },
      },
    });

    // Encuesta cerrada y plantilla publicada: lo único que impide el acta es el proceso congelado (D14).
    await createClosedSurveyRow(prisma, { sessionId });
    const template = await prisma.template.create({
      data: { code: 'ACTA', name: 'Acta de sesión', type: 'MINUTES' },
    });
    await prisma.templateVersion.create({
      data: {
        templateId: template.id,
        number: 1,
        status: 'PUBLISHED',
        content: '<p>Acta</p>',
        publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    });

    return { executionId, activityId, sessionId };
  }

  async function assertAllContentMutationsRejected(status: 'CLOSED' | 'VOIDED') {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const { executionId, activityId, sessionId } = await seedFrozenExecutionWithContent(status);

    const proposeRes = await request(app)
      .post(`/process-executions/${executionId}/schedule/propose`)
      .set('Authorization', `Bearer ${president.token}`)
      .send();
    expect(proposeRes.status).toBe(409);

    const saveScheduleRes = await request(app)
      .put(`/process-executions/${executionId}/schedule`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({
        activities: [
          {
            activity: 'Actividad alterada',
            responsible: 'Otro',
          },
        ],
      });
    expect(saveScheduleRes.status).toBe(409);

    const patchActivityRes = await request(app)
      .patch(`/schedule-activities/${activityId}/status`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ status: 'COMPLETED' });
    expect(patchActivityRes.status).toBe(409);

    const createSessionRes = await request(app)
      .post('/sessions')
      .set('Authorization', `Bearer ${president.token}`)
      .send({
        stakeholderType: 'GRADUATE',
        sessionDate: '2027-05-01',
        startTime: '15:00',
        modality: 'VIRTUAL',
        meetingUrl: 'https://meet.example.test/new',
        recordingUrl: 'https://meet.example.test/new-recording',
        executionIds: [executionId],
      });
    expect(createSessionRes.status).toBe(409);

    const updateSessionRes = await request(app)
      .patch(`/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({
        startTime: '16:00',
      });
    expect(updateSessionRes.status).toBe(409);

    const attendeesRes = await request(app)
      .put(`/sessions/${sessionId}/attendees`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({
        attendees: [],
      });
    expect(attendeesRes.status).toBe(409);

    const evidenceRes = await request(app)
      .post(`/sessions/${sessionId}/evidences`)
      .query({ kind: 'PHOTO', description: 'Foto bloqueada', fileName: 'foto.jpg' })
      .set('Authorization', `Bearer ${president.token}`)
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x01]));
    expect(evidenceRes.status).toBe(409);

    const evidenceLinkRes = await request(app)
      .post(`/sessions/${sessionId}/evidences/links`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ url: 'https://meet.example.test/bloqueado', description: 'Enlace bloqueado' });
    expect(evidenceLinkRes.status).toBe(409);

    const createSurveyRes = await request(app)
      .post(`/sessions/${sessionId}/surveys`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({
        title: 'Encuesta bloqueada',
      });
    expect(createSurveyRes.status).toBe(409);

    const minutesRes = await request(app)
      .post(`/sessions/${sessionId}/minutes`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({});
    expect(minutesRes.status).toBe(409);

    return { executionId, activityId, sessionId };
  }

  it('rejects every content mutation of a closed execution', async () => {
    await assertAllContentMutationsRejected('CLOSED');
  }, 5_000);

  it('rejects every content mutation of a voided execution', async () => {
    await assertAllContentMutationsRejected('VOIDED');
  }, 5_000);

  it('leaves the schedule and the sessions unchanged after the rejected calls', async () => {
    const { executionId, activityId, sessionId } =
      await assertAllContentMutationsRejected('CLOSED');

    const activities = await prisma.scheduleActivity.findMany({
      where: { processExecutionId: executionId },
    });
    expect(activities).toHaveLength(1);
    expect(activities[0]?.id).toBe(activityId);
    expect(activities[0]?.activity).toBe('Actividad original');
    expect(activities[0]?.status).toBe('PENDING');

    const sessions = await prisma.session.findMany({
      where: { executions: { some: { processExecutionId: executionId } } },
    });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.id).toBe(sessionId);
    expect(sessions[0]?.startTime).toBe('10:00');

    // El rechazo no deja acta ni consume correlativo (RS-003, RNF-017).
    expect(await prisma.minutes.count()).toBe(0);
    expect(await prisma.minutesSequence.count()).toBe(0);
  }, 5_000);

  it('covers every mutating operation that targets an execution', () => {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const openapiPath = path.resolve(currentDir, '../../../../../openapi/openapi.json');
    const spec = JSON.parse(fs.readFileSync(openapiPath, 'utf8')) as {
      paths: Record<string, Record<string, unknown>>;
    };

    const mutatingMethods = new Set(['post', 'put', 'patch', 'delete']);
    const targetPrefixes = ['/process-executions', '/schedule-activities', '/sessions'];
    const unclassified: string[] = [];

    for (const [routePath, methods] of Object.entries(spec.paths)) {
      if (!targetPrefixes.some((prefix) => routePath.startsWith(prefix))) {
        continue;
      }
      for (const method of Object.keys(methods)) {
        if (!mutatingMethods.has(method.toLowerCase())) {
          continue;
        }
        const operation = `${method.toUpperCase()} ${routePath}`;
        if (!COVERED_CONTENT_OPERATIONS.has(operation) && !EXEMPT_OPERATIONS.has(operation)) {
          unclassified.push(operation);
        }
      }
    }

    expect(unclassified).toEqual([]);
  }, 5_000);

  it('rejects POST /minutes/{id}/review when the execution is closed and leaves the minutes unchanged', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const { executionId, sessionId } = await seedFrozenExecutionWithContent('CLOSED');
    const execution = await prisma.processExecution.findUniqueOrThrow({
      where: { id: executionId },
    });
    const template = await prisma.template.upsert({
      where: { code: 'ACTA' },
      update: {},
      create: { code: 'ACTA', name: 'Acta de sesión', type: 'MINUTES' },
    });
    const tv =
      (await prisma.templateVersion.findFirst({
        where: { templateId: template.id, status: 'PUBLISHED' },
      })) ??
      (await prisma.templateVersion.create({
        data: {
          templateId: template.id,
          number: 1,
          status: 'PUBLISHED',
          content: '<p>Acta</p>',
          publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      }));
    const minutesRow = await prisma.minutes.create({
      data: {
        sessionId,
        programId: execution.programId,
        year: 2026,
        sequence: 1,
        number: 'AM-EPIS-01/2026',
        status: 'DRAFT',
        templateVersionId: tv.id,
        content: {
          schemaVersion: 1,
          general: {
            sessionDate: '2026-06-15',
            startTime: '11:30',
            modality: 'IN_PERSON',
            meetingUrl: null,
            recordingUrl: null,
            convenedBy: 'Presidente',
          },
          agenda: [{ number: 1, item: 'Punto' }],
          attendees: [],
          results: [],
        },
        createdBy: president.user.id,
      },
    });

    const res = await request(app)
      .post(`/minutes/${minutesRow.id}/review`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ expectedUpdatedAt: minutesRow.updatedAt.toISOString() });

    expect(res.status).toBe(409);
    const unchanged = await prisma.minutes.findUniqueOrThrow({ where: { id: minutesRow.id } });
    expect(unchanged.status).toBe('DRAFT');
  }, 5_000);

  it('rejects POST /minutes/{id}/return when the execution is closed and leaves the minutes unchanged', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const { executionId, sessionId } = await seedFrozenExecutionWithContent('CLOSED');
    const execution = await prisma.processExecution.findUniqueOrThrow({
      where: { id: executionId },
    });
    const template = await prisma.template.upsert({
      where: { code: 'ACTA' },
      update: {},
      create: { code: 'ACTA', name: 'Acta de sesión', type: 'MINUTES' },
    });
    const tv =
      (await prisma.templateVersion.findFirst({
        where: { templateId: template.id, status: 'PUBLISHED' },
      })) ??
      (await prisma.templateVersion.create({
        data: {
          templateId: template.id,
          number: 1,
          status: 'PUBLISHED',
          content: '<p>Acta</p>',
          publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      }));
    const minutesRow = await prisma.minutes.create({
      data: {
        sessionId,
        programId: execution.programId,
        year: 2026,
        sequence: 2,
        number: 'AM-EPIS-02/2026',
        status: 'IN_REVIEW',
        templateVersionId: tv.id,
        content: {
          schemaVersion: 1,
          general: {
            sessionDate: '2026-06-15',
            startTime: '11:30',
            modality: 'IN_PERSON',
            meetingUrl: null,
            recordingUrl: null,
            convenedBy: 'Presidente',
          },
          agenda: [{ number: 1, item: 'Punto' }],
          attendees: [],
          results: [],
        },
        createdBy: president.user.id,
      },
    });

    const res = await request(app)
      .post(`/minutes/${minutesRow.id}/return`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({
        expectedUpdatedAt: minutesRow.updatedAt.toISOString(),
        comment: 'Motivo bloqueado',
      });

    expect(res.status).toBe(409);
    const unchanged = await prisma.minutes.findUniqueOrThrow({ where: { id: minutesRow.id } });
    expect(unchanged.status).toBe('IN_REVIEW');
  }, 5_000);

  it('rejects POST /minutes/{id}/sign when the execution is closed and leaves the minutes unchanged', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const { executionId, sessionId } = await seedFrozenExecutionWithContent('CLOSED');
    const execution = await prisma.processExecution.findUniqueOrThrow({
      where: { id: executionId },
    });
    const template = await prisma.template.upsert({
      where: { code: 'ACTA' },
      update: {},
      create: { code: 'ACTA', name: 'Acta de sesión', type: 'MINUTES' },
    });
    const tv =
      (await prisma.templateVersion.findFirst({
        where: { templateId: template.id, status: 'PUBLISHED' },
      })) ??
      (await prisma.templateVersion.create({
        data: {
          templateId: template.id,
          number: 1,
          status: 'PUBLISHED',
          content: '<p>Acta</p>',
          publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      }));
    const minutesRow = await prisma.minutes.create({
      data: {
        sessionId,
        programId: execution.programId,
        year: 2026,
        sequence: 3,
        number: 'AM-EPIS-03/2026',
        status: 'IN_REVIEW',
        templateVersionId: tv.id,
        content: {
          schemaVersion: 1,
          general: {
            sessionDate: '2026-06-15',
            startTime: '11:30',
            modality: 'IN_PERSON',
            meetingUrl: null,
            recordingUrl: null,
            convenedBy: 'Presidente',
          },
          agenda: [{ number: 1, item: 'Punto' }],
          attendees: [],
          results: [],
        },
        createdBy: president.user.id,
      },
    });

    const res = await request(app)
      .post(`/minutes/${minutesRow.id}/sign`)
      .query({ expectedUpdatedAt: minutesRow.updatedAt.toISOString() })
      .set('Authorization', `Bearer ${president.token}`)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4\n% bloqueado\n'));

    expect(res.status).toBe(409);
    const unchanged = await prisma.minutes.findUniqueOrThrow({ where: { id: minutesRow.id } });
    expect(unchanged.status).toBe('IN_REVIEW');
    expect(unchanged.signedFileId).toBeNull();
  }, 5_000);

  it('rejects POST /minutes/{id}/correct when the execution is closed and creates nothing', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const { executionId, sessionId } = await seedFrozenExecutionWithContent('CLOSED');
    const execution = await prisma.processExecution.findUniqueOrThrow({
      where: { id: executionId },
    });
    const template = await prisma.template.upsert({
      where: { code: 'ACTA' },
      update: {},
      create: { code: 'ACTA', name: 'Acta de sesión', type: 'MINUTES' },
    });
    const tv =
      (await prisma.templateVersion.findFirst({
        where: { templateId: template.id, status: 'PUBLISHED' },
      })) ??
      (await prisma.templateVersion.create({
        data: {
          templateId: template.id,
          number: 1,
          status: 'PUBLISHED',
          content: '<p>Acta</p>',
          publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      }));
    const minutesRow = await prisma.minutes.create({
      data: {
        sessionId,
        programId: execution.programId,
        year: 2026,
        sequence: 4,
        number: 'AM-EPIS-04/2026',
        status: 'SIGNED',
        templateVersionId: tv.id,
        content: { schemaVersion: 1 },
        createdBy: president.user.id,
      },
    });
    const minutesBefore = await prisma.minutes.count();

    const res = await request(app)
      .post(`/minutes/${minutesRow.id}/correct`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ reason: 'Error en la fecha' });

    expect(res.status).toBe(409);
    expect(await prisma.minutes.count()).toBe(minutesBefore);
    const unchanged = await prisma.minutes.findUniqueOrThrow({ where: { id: minutesRow.id } });
    expect(unchanged.status).toBe('SIGNED');
  }, 5_000);
});
