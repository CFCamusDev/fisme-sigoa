import { createHash, randomUUID } from 'node:crypto';
import { minutesDtoSchema, MINUTES_SIGNED_PDF_MAX_BYTES, type MinutesDto } from '@sigoa/shared';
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
const PDF_SHA256 = createHash('sha256').update(PDF).digest('hex');

describe('Minutes sign routes (PostgreSQL real, HU-045, RF-045, RNF-009, RNF-017)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-minutes-sign-routes',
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

  let startMinute = 0;
  /** Genera el acta, siembra el Comité y la envía a revisión: queda En revisión lista para firmar. */
  async function createInReviewMinutes(memberToken: string) {
    await ensureActaTemplate();
    startMinute += 1;
    const fixture = await createSessionFixture(prisma, {
      startTime: `11:${String(startMinute).padStart(2, '0')}`,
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
    const reviewed = await request(app)
      .post(`/minutes/${draft.id}/review`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ expectedUpdatedAt: draft.updatedAt });
    expect(reviewed.status).toBe(200);
    return { dto: minutesDtoSchema.parse(reviewed.body), fixture, draft };
  }

  const postSign = (
    token: string,
    id: string,
    options: { expectedUpdatedAt?: string; query?: Record<string, string> } = {},
  ) => {
    const query = options.query ?? { expectedUpdatedAt: options.expectedUpdatedAt ?? '' };
    return request(app)
      .post(`/minutes/${id}/sign`)
      .query(query)
      .set('Authorization', `Bearer ${token}`);
  };

  const signPdf = (token: string, dto: MinutesDto, content: Buffer = PDF) =>
    postSign(token, dto.id, { expectedUpdatedAt: dto.updatedAt })
      .set('Content-Type', 'application/pdf')
      .send(content);

  it('signs minutes in review and stores the sha256 of the pdf', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { dto } = await createInReviewMinutes(member.token);

    const res = await signPdf(president.token, dto);

    expect(res.status).toBe(201);
    const signed = minutesDtoSchema.parse(res.body);
    expect(signed.status).toBe('SIGNED');
    expect(signed.signature).toMatchObject({
      sha256: PDF_SHA256,
      sizeBytes: PDF.length,
      signedById: president.user.id,
    });
    expect(JSON.stringify(res.body)).not.toContain('memory://');

    const row = await prisma.minutes.findUniqueOrThrow({
      where: { id: dto.id },
      include: { signedFile: true },
    });
    expect(row.status).toBe('SIGNED');
    expect(row.signedBy).toBe(president.user.id);
    expect(row.signedAt).not.toBeNull();
    expect(row.signedFile?.sha256).toBe(PDF_SHA256);
    expect(row.signedFile?.mimeType).toBe('application/pdf');
    expect(fileStorage.hasFile(row.signedFile!.publicId)).toBe(true);

    const audits = await prisma.auditLog.findMany({
      where: { entity: 'Minutes', entityId: dto.id, action: 'STATE_CHANGE' },
      orderBy: { sequence: 'asc' },
    });
    expect(audits).toHaveLength(2);
    expect(JSON.stringify(audits[1]?.after)).toContain(PDF_SHA256);
  }, 5_000);

  it('shows the signature when reading signed minutes and null while not signed', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { dto, fixture } = await createInReviewMinutes(member.token);

    const before = await request(app)
      .get(`/sessions/${fixture.sessionId}/minutes`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(minutesDtoSchema.parse(before.body).signature).toBeNull();

    expect((await signPdf(president.token, dto)).status).toBe(201);

    const after = await request(app)
      .get(`/sessions/${fixture.sessionId}/minutes`)
      .set('Authorization', `Bearer ${member.token}`);
    const read = minutesDtoSchema.parse(after.body);
    expect(read.status).toBe('SIGNED');
    expect(read.signature?.sha256).toBe(PDF_SHA256);
  }, 5_000);

  it('rejects hostile input with 400 and leaves the minutes untouched', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { dto } = await createInReviewMinutes(member.token);
    const filesBefore = fileStorage.size;

    const emptyBody = await postSign(president.token, dto.id, {
      expectedUpdatedAt: dto.updatedAt,
    }).set('Content-Type', 'application/pdf');
    const wrongType = await postSign(president.token, dto.id, {
      expectedUpdatedAt: dto.updatedAt,
    })
      .set('Content-Type', 'application/json')
      .send({ pdf: 'x' });
    const png = await postSign(president.token, dto.id, { expectedUpdatedAt: dto.updatedAt })
      .set('Content-Type', 'image/png')
      .send(PDF);
    const fakePdf = await signPdf(president.token, dto, Buffer.from('esto no es un pdf'));
    const tooBig = await signPdf(
      president.token,
      dto,
      Buffer.concat([Buffer.from('%PDF'), Buffer.alloc(MINUTES_SIGNED_PDF_MAX_BYTES)]),
    );
    const unknownField = await postSign(president.token, dto.id, {
      query: { expectedUpdatedAt: dto.updatedAt, fileName: 'a.pdf' },
    })
      .set('Content-Type', 'application/pdf')
      .send(PDF);
    const missingStamp = await postSign(president.token, dto.id, { query: {} })
      .set('Content-Type', 'application/pdf')
      .send(PDF);
    const badStamp = await postSign(president.token, dto.id, { expectedUpdatedAt: 'ayer' })
      .set('Content-Type', 'application/pdf')
      .send(PDF);
    const longId = await signPdf(president.token, { ...dto, id: 'x'.repeat(500) });

    for (const res of [
      emptyBody,
      wrongType,
      png,
      fakePdf,
      tooBig,
      unknownField,
      missingStamp,
      badStamp,
      longId,
    ]) {
      expect(res.status).toBe(400);
    }
    expect(fileStorage.size).toBe(filesBefore);
    const row = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
    expect(row.status).toBe('IN_REVIEW');
    expect(row.signedFileId).toBeNull();
  }, 5_000);

  it('rejects unauthenticated (401), forbidden (403) and missing minutes (404)', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const teacher = await createActor(['TEACHER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { dto } = await createInReviewMinutes(member.token);

    const anonymous = await request(app)
      .post(`/minutes/${dto.id}/sign`)
      .query({ expectedUpdatedAt: dto.updatedAt })
      .set('Content-Type', 'application/pdf')
      .send(PDF);

    expect(anonymous.status).toBe(401);
    expect((await signPdf(teacher.token, dto)).status).toBe(403);
    // El miembro del Comité puede editar y enviar, pero no firmar (matriz de permisos).
    expect((await signPdf(member.token, dto)).status).toBe(403);
    expect((await signPdf(president.token, { ...dto, id: 'missing-id' })).status).toBe(404);
    expect(fileStorage.hasFile('minutes-signed/none')).toBe(false);
    expect(
      (await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } })).signedFileId,
    ).toBeNull();
  }, 5_000);

  it('returns 409 when the minutes is a draft, the updatedAt is stale or a process is closed', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { dto, fixture } = await createInReviewMinutes(member.token);
    const filesBefore = fileStorage.size;

    const stale = await signPdf(president.token, { ...dto, updatedAt: '2020-01-01T00:00:00.000Z' });
    expect(stale.status).toBe(409);

    await prisma.processExecution.update({
      where: { id: fixture.processExecutionId },
      data: { status: 'CLOSED' },
    });
    expect((await signPdf(president.token, dto)).status).toBe(409);
    await prisma.processExecution.update({
      where: { id: fixture.processExecutionId },
      data: { status: 'IN_PROGRESS' },
    });

    const returned = await request(app)
      .post(`/minutes/${dto.id}/return`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ expectedUpdatedAt: dto.updatedAt, comment: 'Corregir el acuerdo 2' });
    expect(returned.status).toBe(200);
    const draft = minutesDtoSchema.parse(returned.body);
    expect(draft.status).toBe('DRAFT');
    expect((await signPdf(president.token, draft)).status).toBe(409);

    expect(fileStorage.size).toBe(filesBefore);
  }, 5_000);

  it('rejects edit, review, return and sign on signed minutes with 409 and leaves them intact', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { dto } = await createInReviewMinutes(member.token);
    const signedRes = await signPdf(president.token, dto);
    expect(signedRes.status).toBe(201);
    const signed = minutesDtoSchema.parse(signedRes.body);
    const before = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
    const filesBefore = fileStorage.size;
    const auditsBefore = await prisma.auditLog.count({ where: { entityId: dto.id } });

    const edit = await request(app)
      .patch(`/minutes/${dto.id}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ expectedUpdatedAt: signed.updatedAt, agenda: ['Punto nuevo'], contributions: [] });
    const review = await request(app)
      .post(`/minutes/${dto.id}/review`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ expectedUpdatedAt: signed.updatedAt });
    const back = await request(app)
      .post(`/minutes/${dto.id}/return`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ expectedUpdatedAt: signed.updatedAt, comment: 'Intento de devolver' });
    const again = await signPdf(president.token, signed, Buffer.from('%PDF-1.4\n% otro archivo\n'));

    expect([edit.status, review.status, back.status, again.status]).toEqual([409, 409, 409, 409]);
    const after = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
    expect(after).toEqual(before);
    expect(fileStorage.size).toBe(filesBefore);
    expect(await prisma.auditLog.count({ where: { entityId: dto.id } })).toBe(auditsBefore);
  }, 5_000);

  it('lets exactly one of N simultaneous signatures win over several rounds', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    for (let round = 0; round < ROUNDS; round += 1) {
      const { dto } = await createInReviewMinutes(member.token);
      const filesBefore = fileStorage.size;
      const storedBefore = await prisma.storedFile.count();

      const responses = await Promise.all(
        Array.from({ length: CONCURRENCY }, () => signPdf(president.token, dto)),
      );

      const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409, 409, 409, 409]);
      expect(await prisma.storedFile.count()).toBe(storedBefore + 1);
      expect(fileStorage.size).toBe(filesBefore + 1);
      expect(
        await prisma.auditLog.count({
          where: { entity: 'Minutes', entityId: dto.id, action: 'STATE_CHANGE' },
        }),
      ).toBe(2);
      const row = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
      expect(row.status).toBe('SIGNED');
      expect(row.signedFileId).not.toBeNull();
    }
  }, 5_000);
});
