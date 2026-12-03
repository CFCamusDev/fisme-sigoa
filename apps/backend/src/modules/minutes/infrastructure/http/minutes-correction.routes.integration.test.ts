import { randomUUID } from 'node:crypto';
import { minutesDtoSchema, type MinutesDto } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createClosedSurveyRow } from '../../../../test/factories/closed-surveys.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const ROUNDS = 3;
const CONCURRENCY = 5;
const PDF = Buffer.from('%PDF-1.4\n% acta firmada de prueba\n%%EOF\n');
const REASON = 'Error en la fecha de la sesión';

describe('Minutes correction routes (PostgreSQL real, HU-046, RF-046, RNF-009, RNF-017)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-minutes-correction-routes',
  });
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);
  const fileStorage = new InMemoryFileStorage();

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        dbProvider: uow,
        env,
        emailSender: new InMemoryEmailSender(),
        fileStorage,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function ensureActaTemplate() {
    const template = await prisma.template.upsert({
      where: { code: 'ACTA' },
      update: {},
      create: { code: 'ACTA', name: 'Acta de sesión', type: 'MINUTES' },
    });
    const published = await prisma.templateVersion.findFirst({
      where: { templateId: template.id, status: 'PUBLISHED' },
    });
    if (!published) {
      await prisma.templateVersion.create({
        data: {
          templateId: template.id,
          number: 1,
          status: 'PUBLISHED',
          content: '<p>Acta</p>',
          publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      });
    }
  }

  const signPdf = (token: string, dto: MinutesDto) =>
    request(app)
      .post(`/minutes/${dto.id}/sign`)
      .query({ expectedUpdatedAt: dto.updatedAt })
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/pdf')
      .send(PDF);

  const review = (token: string, dto: MinutesDto) =>
    request(app)
      .post(`/minutes/${dto.id}/review`)
      .set('Authorization', `Bearer ${token}`)
      .send({ expectedUpdatedAt: dto.updatedAt });

  const postCorrect = (token: string, id: string, body: unknown = { reason: REASON }) =>
    request(app)
      .post(`/minutes/${id}/correct`)
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);

  const getById = (token: string, id: string) =>
    request(app).get(`/minutes/${id}`).set('Authorization', `Bearer ${token}`);

  let startMinute = 0;
  /** Genera el acta, siembra el Comité, la envía a revisión y la firma: queda Firmada. */
  async function createSignedMinutes(memberToken: string, presidentToken: string) {
    await ensureActaTemplate();
    startMinute += 1;
    const fixture = await createSessionFixture(prisma, {
      startTime: `12:${String(startMinute).padStart(2, '0')}`,
    });
    await prisma.session.update({
      where: { id: fixture.sessionId },
      data: { sessionDate: new Date('2026-06-15T00:00:00.000Z') },
    });
    await createClosedSurveyRow(prisma, { sessionId: fixture.sessionId });
    const created = await request(app)
      .post(`/sessions/${fixture.sessionId}/minutes`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({});
    expect(created.status).toBe(201);
    const draft = minutesDtoSchema.parse(created.body);
    const row = await prisma.minutes.findUniqueOrThrow({ where: { id: draft.id } });
    await prisma.qualityCommittee.create({
      data: {
        id: randomUUID(),
        programId: row.programId,
        periodStart: new Date('2026-01-01T00:00:00.000Z'),
        periodEnd: new Date('2026-12-31T00:00:00.000Z'),
        createdBy: 'seed-user',
        members: {
          create: [
            {
              id: randomUUID(),
              fullName: 'Dra. Ana Paredes',
              degree: 'Dra.',
              position: 'PRESIDENT',
              userId: null,
              createdBy: 'seed-user',
            },
          ],
        },
      },
    });
    const reviewed = await review(memberToken, draft);
    expect(reviewed.status).toBe(200);
    const signedRes = await signPdf(presidentToken, minutesDtoSchema.parse(reviewed.body));
    expect(signedRes.status).toBe(201);
    return { signed: minutesDtoSchema.parse(signedRes.body), fixture };
  }

  it('creates a draft correction that references the signed minutes', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { signed, fixture } = await createSignedMinutes(member.token, president.token);
    const before = await prisma.minutes.findUniqueOrThrow({ where: { id: signed.id } });

    const res = await postCorrect(president.token, signed.id, { reason: `  ${REASON}  ` });

    expect(res.status).toBe(201);
    const correction = minutesDtoSchema.parse(res.body);
    expect(correction.status).toBe('DRAFT');
    expect(correction.correctedMinutesId).toBe(signed.id);
    expect(correction.correctionReason).toBe(REASON);
    expect(correction.replacedByMinutesId).toBeNull();
    expect(correction.signature).toBeNull();
    expect(correction.number).not.toBe(signed.number);
    expect(correction.sessionId).toBe(signed.sessionId);
    expect(correction.content).toEqual(signed.content);
    expect(correction.contributions.map((c) => c.heading)).toEqual(
      signed.contributions.map((c) => c.heading),
    );

    const after = await prisma.minutes.findUniqueOrThrow({ where: { id: signed.id } });
    expect(after).toEqual(before);
    const audits = await prisma.auditLog.findMany({
      where: { entity: 'Minutes', entityId: correction.id, action: 'CREATE' },
    });
    expect(audits).toHaveLength(1);

    const bySession = await request(app)
      .get(`/sessions/${fixture.sessionId}/minutes`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(minutesDtoSchema.parse(bySession.body).id).toBe(correction.id);
    const original = await getById(member.token, signed.id);
    const originalDto = minutesDtoSchema.parse(original.body);
    expect(originalDto.status).toBe('SIGNED');
    expect(originalDto.replacedByMinutesId).toBe(correction.id);
  }, 5_000);

  it('shows the original as voided with a link to its correction after signing the correction', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { signed, fixture } = await createSignedMinutes(member.token, president.token);
    const before = await prisma.minutes.findUniqueOrThrow({
      where: { id: signed.id },
      include: { signedFile: true },
    });
    const correction = minutesDtoSchema.parse((await postCorrect(president.token, signed.id)).body);
    const edited = await request(app)
      .patch(`/minutes/${correction.id}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        expectedUpdatedAt: correction.updatedAt,
        agenda: ['Punto corregido'],
        contributions: correction.contributions.map((c) => ({ id: c.id, text: c.text })),
      });
    expect(edited.status).toBe(200);
    const inReview = await review(member.token, minutesDtoSchema.parse(edited.body));
    expect(inReview.status).toBe(200);

    const signedCorrection = await signPdf(president.token, minutesDtoSchema.parse(inReview.body));

    expect(signedCorrection.status).toBe(201);
    const original = minutesDtoSchema.parse((await getById(member.token, signed.id)).body);
    expect(original.status).toBe('VOIDED');
    expect(original.replacedByMinutesId).toBe(correction.id);
    expect(original.content).toEqual(signed.content);
    expect(original.signature).toEqual(signed.signature);
    const after = await prisma.minutes.findUniqueOrThrow({
      where: { id: signed.id },
      include: { signedFile: true },
    });
    expect(after.content).toEqual(before.content);
    expect(after.signedFile).toEqual(before.signedFile);
    expect(after.number).toBe(before.number);
    expect(after.status).toBe('VOIDED');

    const bySession = minutesDtoSchema.parse(
      (
        await request(app)
          .get(`/sessions/${fixture.sessionId}/minutes`)
          .set('Authorization', `Bearer ${member.token}`)
      ).body,
    );
    expect(bySession.id).toBe(correction.id);
    expect(bySession.status).toBe('SIGNED');

    const audits = await prisma.auditLog.findMany({
      where: { entity: 'Minutes', entityId: signed.id, action: 'STATE_CHANGE' },
      orderBy: { sequence: 'asc' },
    });
    expect(JSON.stringify(audits.at(-1)?.after)).toContain('VOIDED');
    const second = await postCorrect(president.token, signed.id);
    expect(second.status).toBe(409);
  }, 5_000);

  it('rejects hostile input with 400 and creates nothing', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { signed } = await createSignedMinutes(member.token, president.token);

    const responses = [
      await postCorrect(president.token, signed.id, {}),
      await postCorrect(president.token, signed.id, { reason: '' }),
      await postCorrect(president.token, signed.id, { reason: '    ' }),
      await postCorrect(president.token, signed.id, { reason: 'x'.repeat(1001) }),
      await postCorrect(president.token, signed.id, { reason: 42 }),
      await postCorrect(president.token, signed.id, { reason: REASON, status: 'VOIDED' }),
      await request(app)
        .post(`/minutes/${signed.id}/correct`)
        .query({ force: '1' })
        .set('Authorization', `Bearer ${president.token}`)
        .send({ reason: REASON }),
      await postCorrect(president.token, 'x'.repeat(500)),
    ];

    for (const res of responses) {
      expect(res.status).toBe(400);
    }
    expect(await prisma.minutes.count({ where: { sessionId: signed.sessionId } })).toBe(1);
  }, 5_000);

  it('accepts a reason of exactly 1000 characters', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { signed } = await createSignedMinutes(member.token, president.token);

    const res = await postCorrect(president.token, signed.id, { reason: 'x'.repeat(1000) });

    expect(res.status).toBe(201);
  }, 5_000);

  it('rejects unauthenticated (401), forbidden (403) and missing minutes (404)', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const teacher = await createActor(['TEACHER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { signed } = await createSignedMinutes(member.token, president.token);

    const anonymous = await request(app)
      .post(`/minutes/${signed.id}/correct`)
      .send({ reason: REASON });

    expect(anonymous.status).toBe(401);
    expect((await postCorrect(teacher.token, signed.id)).status).toBe(403);
    // El miembro del Comité edita y envía, pero no anula ni corrige (matriz de permisos).
    expect((await postCorrect(member.token, signed.id)).status).toBe(403);
    expect((await postCorrect(president.token, 'missing-id')).status).toBe(404);
    expect(await prisma.minutes.count({ where: { sessionId: signed.sessionId } })).toBe(1);
  }, 5_000);

  it('returns 409 when the minutes are not signed, already corrected or a process is closed', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { signed, fixture } = await createSignedMinutes(member.token, president.token);

    await prisma.processExecution.update({
      where: { id: fixture.processExecutionId },
      data: { status: 'CLOSED' },
    });
    expect((await postCorrect(president.token, signed.id)).status).toBe(409);
    await prisma.processExecution.update({
      where: { id: fixture.processExecutionId },
      data: { status: 'IN_PROGRESS' },
    });

    const created = await postCorrect(president.token, signed.id);
    expect(created.status).toBe(201);
    const draft = minutesDtoSchema.parse(created.body);
    expect((await postCorrect(president.token, signed.id)).status).toBe(409);
    // Una corrección en Borrador no se corrige.
    expect((await postCorrect(president.token, draft.id)).status).toBe(409);
    // Con una corrección en curso no se genera otra acta para la sesión.
    const generate = await request(app)
      .post(`/sessions/${fixture.sessionId}/minutes`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({});
    expect(generate.status).toBe(409);
    expect(await prisma.minutes.count({ where: { sessionId: signed.sessionId } })).toBe(2);
  }, 5_000);

  it('reads minutes by id with null correction fields when there is no correction', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { signed } = await createSignedMinutes(member.token, president.token);

    const res = await getById(member.token, signed.id);

    expect(res.status).toBe(200);
    const dto = minutesDtoSchema.parse(res.body);
    expect(dto.correctedMinutesId).toBeNull();
    expect(dto.correctionReason).toBeNull();
    expect(dto.replacedByMinutesId).toBeNull();
    expect((await request(app).get(`/minutes/${signed.id}`)).status).toBe(401);
    expect((await getById(member.token, 'missing-id')).status).toBe(404);
    expect((await getById(member.token, 'x'.repeat(500))).status).toBe(400);
  }, 5_000);

  it('lets exactly one of N simultaneous corrections win over several rounds', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    for (let round = 0; round < ROUNDS; round += 1) {
      const { signed } = await createSignedMinutes(member.token, president.token);
      const sequencesBefore = await prisma.minutesSequence.findFirstOrThrow({
        where: {
          programId: (await prisma.minutes.findUniqueOrThrow({ where: { id: signed.id } }))
            .programId,
        },
      });

      const responses = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => postCorrect(president.token, signed.id)),
      );

      const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409, 409, 409, 409]);
      expect(await prisma.minutes.count({ where: { correctedMinutesId: signed.id } })).toBe(1);
      const winner = minutesDtoSchema.parse(responses.find((r) => r.status === 201)!.body);
      expect(
        await prisma.auditLog.count({
          where: { entity: 'Minutes', action: 'CREATE', entityId: winner.id },
        }),
      ).toBe(1);
      const sequencesAfter = await prisma.minutesSequence.findFirstOrThrow({
        where: { programId: sequencesBefore.programId },
      });
      expect(sequencesAfter.lastNumber).toBe(sequencesBefore.lastNumber + 1);
    }
  }, 5_000);

  it('voids the original exactly once when two signatures of the correction race', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    for (let round = 0; round < ROUNDS; round += 1) {
      const { signed } = await createSignedMinutes(member.token, president.token);
      const correction = minutesDtoSchema.parse(
        (await postCorrect(president.token, signed.id)).body,
      );
      const inReview = minutesDtoSchema.parse((await review(member.token, correction)).body);

      const responses = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => signPdf(president.token, inReview)),
      );

      const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409, 409, 409, 409]);
      expect((await prisma.minutes.findUniqueOrThrow({ where: { id: signed.id } })).status).toBe(
        'VOIDED',
      );
      expect(
        (await prisma.minutes.findUniqueOrThrow({ where: { id: correction.id } })).status,
      ).toBe('SIGNED');
      const voidAudits = await prisma.auditLog.findMany({
        where: { entity: 'Minutes', entityId: signed.id, action: 'STATE_CHANGE' },
      });
      expect(voidAudits.filter((a) => JSON.stringify(a.after).includes('VOIDED'))).toHaveLength(1);
    }
  }, 5_000);
});
