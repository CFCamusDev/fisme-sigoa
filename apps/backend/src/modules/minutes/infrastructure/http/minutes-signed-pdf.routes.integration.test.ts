import { createHash } from 'node:crypto';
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
import { createMinutesRow } from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const SIGNED_PDF_BYTES = Buffer.from('%PDF-1.4\n% acta firmada escaneada\n%%EOF\n');
const SIGNED_PDF_SHA256 = createHash('sha256').update(SIGNED_PDF_BYTES).digest('hex');

describe('GET /minutes/:id/signed-pdf (PostgreSQL real, HU-096, T-096-30)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-minutes-signed-pdf',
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
    fileStorage.clear();
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function seedSignedMinutes(actorId: string, status: 'SIGNED' | 'VOIDED' = 'SIGNED') {
    const { sessionId } = await createSessionFixture(prisma);
    const minutes = await createMinutesRow(prisma, { sessionId, status });
    const storedUpload = await fileStorage.upload({
      content: SIGNED_PDF_BYTES,
      originalName: 'acta-firmada.pdf',
      mimeType: 'application/pdf',
      folder: 'minutes-signed',
    });
    const storedRow = await prisma.storedFile.create({
      data: {
        provider: storedUpload.provider,
        publicId: storedUpload.publicId,
        url: storedUpload.url,
        mimeType: storedUpload.mimeType,
        sizeBytes: storedUpload.sizeBytes,
        sha256: SIGNED_PDF_SHA256,
      },
    });
    await prisma.minutes.update({
      where: { id: minutes.id },
      data: {
        signedFileId: storedRow.id,
        signedAt: new Date('2026-12-12T10:00:00.000Z'),
        signedBy: actorId,
      },
    });
    return minutes.id;
  }

  it('downloads the exact signed pdf bytes with headers and DOWNLOAD audit', async () => {
    const actor = await createActor(['COMMITTEE_MEMBER']);
    const minutesId = await seedSignedMinutes(actor.user.id);

    const res = await request(app)
      .get(`/minutes/${minutesId}/signed-pdf`)
      .set('Authorization', `Bearer ${actor.token}`)
      .responseType('blob');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="acta-.*-firmada\.pdf"$/,
    );
    expect(res.headers['cache-control']).toBe('no-store');
    expect(Buffer.isBuffer(res.body) ? res.body : Buffer.from(res.body)).toEqual(SIGNED_PDF_BYTES);

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'Minutes', entityId: minutesId, action: 'DOWNLOAD' },
    });
    expect(audit).not.toBeNull();
    expect(audit?.after).toMatchObject({ kind: 'SIGNED_FILE', sha256: SIGNED_PDF_SHA256 });
  }, 5_000);

  it('returns 409 for a draft minutes and 404 when missing', async () => {
    const actor = await createActor(['COMMITTEE_MEMBER']);
    const { sessionId } = await createSessionFixture(prisma);
    const draft = await createMinutesRow(prisma, { sessionId, status: 'DRAFT' });

    const draftRes = await request(app)
      .get(`/minutes/${draft.id}/signed-pdf`)
      .set('Authorization', `Bearer ${actor.token}`);
    expect(draftRes.status).toBe(409);

    const missingRes = await request(app)
      .get('/minutes/nonexistent-minutes-id/signed-pdf')
      .set('Authorization', `Bearer ${actor.token}`);
    expect(missingRes.status).toBe(404);
  }, 5_000);

  it('rejects oversized id and unknown query params, and enforces 401/403', async () => {
    const unauthRes = await request(app).get('/minutes/min-1/signed-pdf');
    expect(unauthRes.status).toBe(401);

    const teacher = await createActor(['TEACHER']);
    const forbiddenRes = await request(app)
      .get('/minutes/min-1/signed-pdf')
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(forbiddenRes.status).toBe(403);

    const member = await createActor(['COMMITTEE_MEMBER']);
    const longIdRes = await request(app)
      .get(`/minutes/${'a'.repeat(500)}/signed-pdf`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(longIdRes.status).toBe(400);

    const extraQueryRes = await request(app)
      .get('/minutes/min-1/signed-pdf?extra=1')
      .set('Authorization', `Bearer ${member.token}`);
    expect(extraQueryRes.status).toBe(400);
  }, 5_000);
});
