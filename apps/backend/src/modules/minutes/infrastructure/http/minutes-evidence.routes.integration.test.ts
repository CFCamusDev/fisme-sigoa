import { randomUUID } from 'node:crypto';
import {
  MINUTES_EVIDENCE_MAX_IMAGE_BYTES,
  MINUTES_EVIDENCE_MAX_IMAGES,
  minutesDtoSchema,
} from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import type { PdfGenerator } from '../../../../shared/pdf/pdf-generator.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createClosedSurveyRow } from '../../../../test/factories/closed-surveys.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function makePngBytes(size: number): Buffer {
  const buf = Buffer.alloc(size, 0x33);
  PNG_1X1.copy(buf, 0, 0, Math.min(PNG_1X1.length, size));
  return buf;
}

const ACTA_VARIABLES = [
  { key: 'logo.url', label: 'Escudo' },
  { key: 'minutes.number', label: 'Número' },
  { key: 'minutes.convenedBy', label: 'Convocado por' },
  { key: 'minutes.dateTime', label: 'Fecha y hora' },
  { key: 'minutes.modality', label: 'Modalidad' },
  { key: 'minutes.meetingUrl', label: 'Enlace' },
  { key: 'minutes.recordingUrl', label: 'Grabación' },
  { key: 'agenda.number', label: 'N°' },
  { key: 'agenda.item', label: 'Punto' },
  { key: 'attendees.number', label: 'N°' },
  { key: 'attendees.name', label: 'Nombre' },
  { key: 'attendees.role', label: 'Cargo' },
  { key: 'results.code', label: 'Código' },
  { key: 'results.statement', label: 'Enunciado' },
  { key: 'results.levels', label: 'Porcentajes' },
  { key: 'results.total', label: 'Respuestas' },
  { key: 'contributions.code', label: 'Código' },
  { key: 'contributions.text', label: 'Aporte' },
  { key: 'evidence.caption', label: 'Descripción' },
  { key: 'evidence.url', label: 'Imagen' },
  { key: 'signers.name', label: 'Firmante' },
  { key: 'signers.role', label: 'Cargo' },
];

const ACTA_HTML =
  '<header><p>UNTRM · FISME · EPIS</p><img src="{{logo.url}}" /></header>' +
  '<h1>Acta {{minutes.number}}</h1>' +
  '<table><tbody><tr data-repeat="evidence"><td>{{evidence.caption}}</td><td><img src="{{evidence.url}}" /></td></tr></tbody></table>';

describe('Minutes frozen evidences HTTP integration (PostgreSQL real, HU-093)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-minutes-evidence-http',
  });
  const fileStorage = new InMemoryFileStorage();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const renderMock = vi.fn<PdfGenerator['render']>(async ({ html }) =>
    Buffer.from(`%PDF-1.4\n${html}`, 'utf8'),
  );
  const pdfGenerator: PdfGenerator = {
    render: renderMock,
    close: async () => {},
  };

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
        pdfGenerator,
      });
    },
  });

  beforeEach(async () => {
    fileStorage.clear();
    renderMock.mockClear();
    renderMock.mockImplementation(async ({ html }) => Buffer.from(`%PDF-1.4\n${html}`, 'utf8'));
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
    const existing = await prisma.templateVersion.findFirst({
      where: { templateId: template.id, status: 'PUBLISHED' },
    });
    if (!existing) {
      await prisma.templateVersion.create({
        data: {
          templateId: template.id,
          number: 1,
          status: 'PUBLISHED',
          content: ACTA_HTML,
          variables: ACTA_VARIABLES,
          publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      });
    }
    return template;
  }

  let minuteCounter = 0;
  async function createSessionWithDraftMinutes(token: string) {
    await ensureActaTemplate();
    minuteCounter += 1;
    const fixture = await createSessionFixture(prisma, {
      startTime: `10:${String(minuteCounter % 60).padStart(2, '0')}`,
    });
    await prisma.session.update({
      where: { id: fixture.sessionId },
      data: { sessionDate: new Date('2026-06-15T00:00:00.000Z') },
    });
    await createClosedSurveyRow(prisma, { sessionId: fixture.sessionId });
    const res = await request(app)
      .post(`/sessions/${fixture.sessionId}/minutes`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(201);
    const minutes = minutesDtoSchema.parse(res.body);
    const row = await prisma.minutes.findUniqueOrThrow({ where: { id: minutes.id } });
    await prisma.qualityCommittee.create({
      data: {
        id: randomUUID(),
        programId: row.programId,
        periodStart: new Date('2026-01-01T00:00:00.000Z'),
        periodEnd: new Date('2026-12-31T00:00:00.000Z'),
        createdBy: 'seed',
        members: {
          create: [
            {
              fullName: 'Dra. Ana Paredes',
              degree: 'Dra.',
              position: 'PRESIDENT',
              createdBy: 'seed',
            },
          ],
        },
      },
    });
    return { minutes, sessionId: fixture.sessionId, programId: row.programId };
  }

  async function uploadPng(
    token: string,
    sessionId: string,
    description: string,
    fileName = 'foto.png',
    bytes: Buffer = PNG_1X1,
  ) {
    const res = await request(app)
      .post(
        `/sessions/${sessionId}/evidences?kind=PHOTO&description=${encodeURIComponent(description)}&fileName=${encodeURIComponent(fileName)}`,
      )
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'image/png')
      .send(bytes);
    expect(res.status).toBe(201);
    return res.body as { id: string; frozen: boolean };
  }

  it('freezes evidences on review, blocks delete with 409, and keeps signed pdf immutable (CA1, CA2, CA3, CA4, CA7)', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { minutes, sessionId } = await createSessionWithDraftMinutes(member.token);
    const ev1 = await uploadPng(member.token, sessionId, 'Foto inicial');

    // CA4: Borrador muestra vista previa
    const draftPdf = await request(app)
      .get(`/minutes/${minutes.id}/pdf`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(draftPdf.status).toBe(200);
    expect(draftPdf.body.toString('utf8')).toContain(
      'Vista previa: el acta está en Borrador y las evidencias pueden cambiar.',
    );
    expect(draftPdf.body.toString('utf8')).toContain('Foto inicial');

    // CA1: Enviar a revisión congela evidencias en el DTO y marca frozen=true
    const reviewRes = await request(app)
      .post(`/minutes/${minutes.id}/review`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ expectedUpdatedAt: minutes.updatedAt });
    expect(reviewRes.status).toBe(200);
    const inReview = minutesDtoSchema.parse(reviewRes.body);
    expect(inReview.reviewSnapshot?.evidences.map((e) => e.evidenceId)).toEqual([ev1.id]);

    const listAfterReview = await request(app)
      .get(`/sessions/${sessionId}/evidences`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(listAfterReview.body.items[0]?.frozen).toBe(true);

    // CA2: Borrar evidencia congelada responde 409 con mensaje exacto
    const delRes = await request(app)
      .delete(`/evidences/${ev1.id}`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(delRes.status).toBe(409);
    expect(delRes.body.error?.message).toBe(
      'La evidencia forma parte de un acta en revisión o firmada',
    );

    // Firmar el acta
    const signRes = await request(app)
      .post(
        `/minutes/${minutes.id}/sign?expectedUpdatedAt=${encodeURIComponent(inReview.updatedAt)}`,
      )
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4\nfirmado\n'));
    expect(signRes.status).toBe(201);

    // CA7: Agregar nueva evidencia después de firmar no altera el PDF del acta firmada
    await uploadPng(member.token, sessionId, 'Foto posterior a firma', 'despues.png');
    const signedPdf = await request(app)
      .get(`/minutes/${minutes.id}/pdf`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(signedPdf.status).toBe(200);
    const html = signedPdf.body.toString('utf8');
    expect(html).toContain('Foto inicial');
    expect(html).not.toContain('Foto posterior a firma');
    expect(html).not.toContain('Vista previa');
  }, 5_000);

  it('freezes current evidences in a correction minutes (CA8) and applies count/weight limits (CA5)', async () => {
    const member = await createActor(['COMMITTEE_MEMBER', 'QUALITY_PRESIDENT']);
    const { minutes, sessionId } = await createSessionWithDraftMinutes(member.token);

    // Subimos 1 pesada (> 3 MiB) + 11 válidas
    await uploadPng(
      member.token,
      sessionId,
      'Pesada',
      'pesada.png',
      makePngBytes(MINUTES_EVIDENCE_MAX_IMAGE_BYTES + 1),
    );
    for (let i = 1; i <= MINUTES_EVIDENCE_MAX_IMAGES + 1; i += 1) {
      await uploadPng(member.token, sessionId, `Foto ${i}`, `f${i}.png`);
    }

    const reviewRes = await request(app)
      .post(`/minutes/${minutes.id}/review`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ expectedUpdatedAt: minutes.updatedAt });
    expect(reviewRes.status).toBe(200);
    const inReview = minutesDtoSchema.parse(reviewRes.body);
    expect(inReview.reviewSnapshot?.evidences).toHaveLength(MINUTES_EVIDENCE_MAX_IMAGES);
    expect(inReview.reviewSnapshot?.omittedEvidenceCount).toBe(2);

    const pdfRes = await request(app)
      .get(`/minutes/${minutes.id}/pdf`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.body.toString('utf8')).toContain(
      '2 evidencia(s) no se incluyó(yeron) por superar el límite de cantidad o de peso.',
    );

    // Firmar y crear acta de corrección (CA8)
    const signRes = await request(app)
      .post(
        `/minutes/${minutes.id}/sign?expectedUpdatedAt=${encodeURIComponent(inReview.updatedAt)}`,
      )
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4\nfirmado\n'));
    expect(signRes.status).toBe(201);

    const corrRes = await request(app)
      .post(`/minutes/${minutes.id}/correct`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ reason: 'Corrección por nuevas fotos' });
    expect(corrRes.status).toBe(201);
    const correction = minutesDtoSchema.parse(corrRes.body);

    const corrReview = await request(app)
      .post(`/minutes/${correction.id}/review`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ expectedUpdatedAt: correction.updatedAt });
    expect(corrReview.status).toBe(200);
    const corrInReview = minutesDtoSchema.parse(corrReview.body);
    expect(corrInReview.reviewSnapshot?.evidences).toHaveLength(MINUTES_EVIDENCE_MAX_IMAGES);
  }, 5_000);

  it('enforces 401/403 permissions, 400 bounds and handles incomplete-but-valid legacy snapshots', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const nobody = await createActor([]);
    const { minutes, sessionId } = await createSessionWithDraftMinutes(member.token);
    const ev = await uploadPng(member.token, sessionId, 'Foto');

    // 401 sin token
    expect((await request(app).get(`/minutes/${minutes.id}/pdf`)).status).toBe(401);
    expect((await request(app).delete(`/evidences/${ev.id}`)).status).toBe(401);

    // 403 sin permiso
    expect(
      (
        await request(app)
          .get(`/minutes/${minutes.id}/pdf`)
          .set('Authorization', `Bearer ${nobody.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/evidences/${ev.id}`)
          .set('Authorization', `Bearer ${nobody.token}`)
      ).status,
    ).toBe(403);

    // 400 fuera de límites (id largo y consulta desconocida)
    expect(
      (
        await request(app)
          .get(`/minutes/${'x'.repeat(65)}/pdf`)
          .set('Authorization', `Bearer ${member.token}`)
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .get(`/minutes/${minutes.id}/pdf?unknown=1`)
          .set('Authorization', `Bearer ${member.token}`)
      ).status,
    ).toBe(400);

    // Snapshot anterior a HU-093 (sin campo evidences) se lee como vacío sin fallar
    await prisma.minutes.update({
      where: { id: minutes.id },
      data: {
        status: 'IN_REVIEW',
        reviewSnapshot: {
          frozenAt: new Date('2026-06-15T12:00:00.000Z').toISOString(),
          committeeId: 'legacy-com',
          signers: [
            {
              memberId: 'm-1',
              fullName: 'Dra. Ana Paredes',
              degree: 'Dra.',
              position: 'PRESIDENT',
              userId: null,
            },
          ],
          results: [],
        },
      },
    });
    const legacyRes = await request(app)
      .get(`/minutes/${minutes.id}`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(legacyRes.status).toBe(200);
    expect(legacyRes.body.reviewSnapshot.evidences).toEqual([]);
    expect(legacyRes.body.reviewSnapshot.omittedEvidenceCount).toBe(0);
  }, 5_000);

  it('rejects a delete that races with a submission and keeps the snapshot consistent', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    for (let round = 0; round < 3; round += 1) {
      const { minutes, sessionId } = await createSessionWithDraftMinutes(member.token);
      const ev = await uploadPng(member.token, sessionId, `Carrera ${round}`);

      const [submitRes, deleteRes] = await Promise.all([
        request(app)
          .post(`/minutes/${minutes.id}/review`)
          .set('Authorization', `Bearer ${member.token}`)
          .send({ expectedUpdatedAt: minutes.updatedAt }),
        request(app).delete(`/evidences/${ev.id}`).set('Authorization', `Bearer ${member.token}`),
      ]);

      expect(submitRes.status).toBe(200);
      const reloaded = minutesDtoSchema.parse(
        (
          await request(app)
            .get(`/minutes/${minutes.id}`)
            .set('Authorization', `Bearer ${member.token}`)
        ).body,
      );

      if (deleteRes.status === 204) {
        expect(reloaded.reviewSnapshot?.evidences).toEqual([]);
      } else {
        expect(deleteRes.status).toBe(409);
        expect(deleteRes.body.error?.message).toBe(
          'La evidencia forma parte de un acta en revisión o firmada',
        );
        expect(reloaded.reviewSnapshot?.evidences.map((e) => e.evidenceId)).toEqual([ev.id]);
      }
    }
  }, 5_000);
});
