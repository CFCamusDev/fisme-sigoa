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
import {
  createMinutesEvidenceLinkRow,
  createMinutesRow,
} from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);
const QUERY = 'kind=PHOTO&description=Foto&fileName=foto.jpg';

describe('DELETE /evidences/:id (PostgreSQL real, HU-041, RF-041, RS-071, RNF-009)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-session-evidences-delete',
  });

  const fileStorage = new InMemoryFileStorage();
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
        fileStorage,
      });
    },
  });

  beforeEach(async () => {
    fileStorage.clear();
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function uploadEvidence(token: string, sessionId: string): Promise<string> {
    const res = await request(app)
      .post(`/sessions/${sessionId}/evidences?${QUERY}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'image/jpeg')
      .send(JPEG);
    expect(res.status).toBe(201);
    return (res.body as { id: string }).id;
  }

  it('deletes the evidence, its file and audits the deletion', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const evidenceId = await uploadEvidence(member.token, sessionId);
    expect(fileStorage.size).toBe(1);

    const res = await request(app)
      .delete(`/evidences/${evidenceId}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(204);
    expect(await prisma.evidence.count()).toBe(0);
    expect(await prisma.storedFile.count()).toBe(0);
    expect(fileStorage.size).toBe(0);
    const audit = await prisma.auditLog.findMany({
      where: { entity: 'Evidence', entityId: evidenceId },
      orderBy: { occurredAt: 'asc' },
    });
    expect(audit.map((row) => row.action)).toEqual(['CREATE', 'VOID']);
  }, 5_000);

  it('returns 404 when the evidence was already deleted', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const evidenceId = await uploadEvidence(member.token, sessionId);
    await request(app)
      .delete(`/evidences/${evidenceId}`)
      .set('Authorization', `Bearer ${member.token}`);

    const again = await request(app)
      .delete(`/evidences/${evidenceId}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(again.status).toBe(404);
  }, 5_000);

  it('returns 404 for an unknown evidence', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .delete('/evidences/missing')
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(404);
  }, 5_000);

  it('returns 400 for an over-long id and for an unknown query', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const longId = await request(app)
      .delete(`/evidences/${'x'.repeat(65)}`)
      .set('Authorization', `Bearer ${member.token}`);
    const unknownQuery = await request(app)
      .delete('/evidences/ev-1?force=1')
      .set('Authorization', `Bearer ${member.token}`);

    expect(longId.status).toBe(400);
    expect(unknownQuery.status).toBe(400);
  }, 5_000);

  it('returns 401 without a session', async () => {
    const res = await request(app).delete('/evidences/ev-1');

    expect(res.status).toBe(401);
  }, 5_000);

  it('returns 403 without sesion.editar and keeps the evidence', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const director = await createActor(['PROGRAM_DIRECTOR']);
    const nobody = await createActor([]);
    const evidenceId = await uploadEvidence(member.token, sessionId);

    const asDirector = await request(app)
      .delete(`/evidences/${evidenceId}`)
      .set('Authorization', `Bearer ${director.token}`);
    const asNobody = await request(app)
      .delete(`/evidences/${evidenceId}`)
      .set('Authorization', `Bearer ${nobody.token}`);

    expect(asDirector.status).toBe(403);
    expect(asNobody.status).toBe(403);
    expect(await prisma.evidence.count()).toBe(1);
    expect(fileStorage.size).toBe(1);
  }, 5_000);

  it('returns 409 when a linked process is closed and keeps the evidence', async () => {
    const { sessionId, processExecutionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const evidenceId = await uploadEvidence(member.token, sessionId);
    await prisma.processExecution.update({
      where: { id: processExecutionId },
      data: { status: 'CLOSED' },
    });

    const res = await request(app)
      .delete(`/evidences/${evidenceId}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(409);
    expect(await prisma.evidence.count()).toBe(1);
    expect(fileStorage.size).toBe(1);
  }, 5_000);

  it('returns 409 and keeps the evidence and its file when the minutes is in review', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const evidenceId = await uploadEvidence(member.token, sessionId);
    const minutes = await createMinutesRow(prisma, { sessionId, status: 'IN_REVIEW' });
    await createMinutesEvidenceLinkRow(prisma, { minutesId: minutes.id, evidenceId });

    const res = await request(app)
      .delete(`/evidences/${evidenceId}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(409);
    expect(await prisma.evidence.count()).toBe(1);
    expect(fileStorage.size).toBe(1);
  }, 5_000);

  it('returns 409 and keeps the evidence and its file when the minutes is signed', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const evidenceId = await uploadEvidence(member.token, sessionId);
    const minutes = await createMinutesRow(prisma, { sessionId, status: 'SIGNED' });
    await createMinutesEvidenceLinkRow(prisma, { minutesId: minutes.id, evidenceId });

    const res = await request(app)
      .delete(`/evidences/${evidenceId}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(409);
    expect(await prisma.evidence.count()).toBe(1);
    expect(fileStorage.size).toBe(1);
  }, 5_000);

  it('deletes the evidence and releases the link when the minutes is voided', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const evidenceId = await uploadEvidence(member.token, sessionId);
    const minutes = await createMinutesRow(prisma, { sessionId, status: 'VOIDED' });
    await createMinutesEvidenceLinkRow(prisma, { minutesId: minutes.id, evidenceId });

    const res = await request(app)
      .delete(`/evidences/${evidenceId}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(204);
    expect(await prisma.evidence.count()).toBe(0);
    expect(await prisma.minutesEvidence.count()).toBe(0);
    expect(fileStorage.size).toBe(0);
  }, 5_000);

  it('keeps link and pdf evidences deletable after the minutes go to review while the image becomes read only', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    // Antes de enviar a revisión (sin acta o en borrador), los tres tipos pueden eliminarse.
    const { sessionId: draftSessionId } = await createSessionFixture(prisma);
    const draftImgId = await uploadEvidence(member.token, draftSessionId);
    const draftPdfRes = await request(app)
      .post(
        `/sessions/${draftSessionId}/evidences?kind=DOCUMENT&description=Acta+PDF&fileName=doc.pdf`,
      )
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4\n%test'));
    expect(draftPdfRes.status).toBe(201);
    const draftLinkRes = await request(app)
      .post(`/sessions/${draftSessionId}/evidences/links`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ url: 'https://meet.example.test/draft', description: 'Enlace borrador' });
    expect(draftLinkRes.status).toBe(201);

    expect(
      (
        await request(app)
          .delete(`/evidences/${draftImgId}`)
          .set('Authorization', `Bearer ${member.token}`)
      ).status,
    ).toBe(204);
    expect(
      (
        await request(app)
          .delete(`/evidences/${(draftPdfRes.body as { id: string }).id}`)
          .set('Authorization', `Bearer ${member.token}`)
      ).status,
    ).toBe(204);
    expect(
      (
        await request(app)
          .delete(`/evidences/${(draftLinkRes.body as { id: string }).id}`)
          .set('Authorization', `Bearer ${member.token}`)
      ).status,
    ).toBe(204);

    // Tras enviar a revisión, solo la imagen incluida en el acta queda protegida (409).
    const { sessionId } = await createSessionFixture(prisma);
    const imageId = await uploadEvidence(member.token, sessionId);
    const pdfRes = await request(app)
      .post(
        `/sessions/${sessionId}/evidences?kind=DOCUMENT&description=PDF+extra&fileName=extra.pdf`,
      )
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4\n%extra'));
    expect(pdfRes.status).toBe(201);
    const linkRes = await request(app)
      .post(`/sessions/${sessionId}/evidences/links`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ url: 'https://meet.example.test/sesion', description: 'Grabación' });
    expect(linkRes.status).toBe(201);

    const minutes = await createMinutesRow(prisma, { sessionId, status: 'IN_REVIEW' });
    await createMinutesEvidenceLinkRow(prisma, { minutesId: minutes.id, evidenceId: imageId });

    const imgDelete = await request(app)
      .delete(`/evidences/${imageId}`)
      .set('Authorization', `Bearer ${member.token}`);
    const pdfDelete = await request(app)
      .delete(`/evidences/${(pdfRes.body as { id: string }).id}`)
      .set('Authorization', `Bearer ${member.token}`);
    const linkDelete = await request(app)
      .delete(`/evidences/${(linkRes.body as { id: string }).id}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(imgDelete.status).toBe(409);
    expect(pdfDelete.status).toBe(204);
    expect(linkDelete.status).toBe(204);
  }, 5_000);
});
