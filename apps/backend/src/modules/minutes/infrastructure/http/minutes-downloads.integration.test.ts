import { createHash } from 'node:crypto';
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
const SIGNED_PDF_BYTES = Buffer.from('%PDF-1.4\n% acta escaneada original\n%%EOF\n');
const SIGNED_PDF_SHA256 = createHash('sha256').update(SIGNED_PDF_BYTES).digest('hex');

const ACTA_HTML =
  '<header><p>UNTRM</p></header>' +
  '<h1>Acta {{minutes.number}}</h1>' +
  '<table><tbody><tr data-repeat="evidence"><td>{{evidence.caption}}</td><td><img src="{{evidence.url}}" /></td></tr></tbody></table>';

describe('Minutes signed and frozen system PDF downloads (PostgreSQL real, HU-096, T-096-32)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-minutes-downloads',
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
    await seedAuthorizationFast(prisma);
    fileStorage.clear();
    renderMock.mockClear();
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function seedSignedMinutesWithFrozenEvidence(actorId: string, token: string) {
    const template =
      (await prisma.template.findUnique({ where: { code: 'ACTA' } })) ??
      (await prisma.template.create({
        data: {
          code: 'ACTA',
          name: 'Acta de sesión',
          type: 'MINUTES',
        },
      }));
    const existingVersion = await prisma.templateVersion.findFirst({
      where: { templateId: template.id, status: 'PUBLISHED' },
    });
    if (!existingVersion) {
      await prisma.templateVersion.create({
        data: {
          templateId: template.id,
          number: 1,
          status: 'PUBLISHED',
          content: ACTA_HTML,
          publishedAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      });
    }
    const { sessionId } = await createSessionFixture(prisma);
    await createClosedSurveyRow(prisma, { sessionId });
    const createRes = await request(app)
      .post(`/sessions/${sessionId}/minutes`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(createRes.status).toBe(201);
    const createdMinutes = createRes.body as { id: string };

    const evUpload = await fileStorage.upload({
      content: PNG_1X1,
      originalName: 'evidencia-congelada.png',
      mimeType: 'image/png',
      folder: 'session-evidences',
    });
    const evFile = await prisma.storedFile.create({
      data: {
        provider: evUpload.provider,
        publicId: evUpload.publicId,
        url: evUpload.url,
        mimeType: 'image/png',
        sizeBytes: evUpload.sizeBytes,
        sha256: evUpload.sha256,
      },
    });
    const evRow = await prisma.evidence.create({
      data: {
        sessionId,
        kind: 'PHOTO',
        description: 'Foto congelada antes de firmar',
        fileName: 'evidencia-congelada.png',
        storedFileId: evFile.id,
        uploadedBy: actorId,
      },
    });

    const signedUpload = await fileStorage.upload({
      content: SIGNED_PDF_BYTES,
      originalName: 'acta-firmada.pdf',
      mimeType: 'application/pdf',
      folder: 'minutes-signed',
    });
    const signedFileRow = await prisma.storedFile.create({
      data: {
        provider: signedUpload.provider,
        publicId: signedUpload.publicId,
        url: signedUpload.url,
        mimeType: signedUpload.mimeType,
        sizeBytes: signedUpload.sizeBytes,
        sha256: SIGNED_PDF_SHA256,
      },
    });

    await prisma.minutes.update({
      where: { id: createdMinutes.id },
      data: {
        status: 'SIGNED',
        signedFileId: signedFileRow.id,
        signedAt: new Date('2026-12-12T10:00:00.000Z'),
        signedBy: actorId,
        reviewSnapshot: {
          frozenAt: '2026-12-12T09:00:00.000Z',
          signers: [{ fullName: 'Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
          evidences: [
            {
              evidenceId: evRow.id,
              order: 1,
              description: 'Foto congelada antes de firmar',
              fileName: 'evidencia-congelada.png',
              sizeBytes: evUpload.sizeBytes,
              sha256: evUpload.sha256,
              mimeType: 'image/png',
            },
          ],
          omittedEvidenceCount: 0,
        },
      },
    });

    return { minutesId: createdMinutes.id, sessionId };
  }

  it('the signed download has the same hash as the uploaded file', async () => {
    const actor = await createActor(['COMMITTEE_MEMBER']);
    const { minutesId } = await seedSignedMinutesWithFrozenEvidence(actor.user.id, actor.token);

    const res = await request(app)
      .get(`/minutes/${minutesId}/signed-pdf`)
      .set('Authorization', `Bearer ${actor.token}`)
      .responseType('blob');

    expect(res.status).toBe(200);
    const body = Buffer.isBuffer(res.body) ? res.body : Buffer.from(res.body);
    const downloadedSha256 = createHash('sha256').update(body).digest('hex');
    expect(downloadedSha256).toBe(SIGNED_PDF_SHA256);
    expect(body).toEqual(SIGNED_PDF_BYTES);
  }, 5_000);

  it('the system pdf stays frozen after the session evidence changes', async () => {
    const actor = await createActor(['COMMITTEE_MEMBER']);
    const { minutesId, sessionId } = await seedSignedMinutesWithFrozenEvidence(
      actor.user.id,
      actor.token,
    );

    const beforeRes = await request(app)
      .get(`/minutes/${minutesId}/pdf`)
      .set('Authorization', `Bearer ${actor.token}`)
      .responseType('blob');
    expect(beforeRes.status).toBe(200);
    const beforeText = (
      Buffer.isBuffer(beforeRes.body) ? beforeRes.body : Buffer.from(beforeRes.body)
    ).toString('utf8');
    expect(beforeText).toContain('Foto congelada antes de firmar');

    // Se agrega una evidencia nueva a la sesión después de firmar el acta.
    const extraUpload = await fileStorage.upload({
      content: PNG_1X1,
      originalName: 'evidencia-posterior.png',
      mimeType: 'image/png',
      folder: 'session-evidences',
    });
    const extraFile = await prisma.storedFile.create({
      data: {
        provider: extraUpload.provider,
        publicId: extraUpload.publicId,
        url: extraUpload.url,
        mimeType: 'image/png',
        sizeBytes: extraUpload.sizeBytes,
        sha256: extraUpload.sha256,
      },
    });
    await prisma.evidence.create({
      data: {
        sessionId,
        kind: 'PHOTO',
        description: 'Foto posterior no congelada',
        fileName: 'evidencia-posterior.png',
        storedFileId: extraFile.id,
        uploadedBy: actor.user.id,
      },
    });

    const afterRes = await request(app)
      .get(`/minutes/${minutesId}/pdf`)
      .set('Authorization', `Bearer ${actor.token}`)
      .responseType('blob');
    expect(afterRes.status).toBe(200);
    const afterText = (
      Buffer.isBuffer(afterRes.body) ? afterRes.body : Buffer.from(afterRes.body)
    ).toString('utf8');
    expect(afterText).toContain('Foto congelada antes de firmar');
    expect(afterText).not.toContain('Foto posterior no congelada');
  }, 5_000);

  it('audits both downloads as DOWNLOAD', async () => {
    const actor = await createActor(['COMMITTEE_MEMBER']);
    const { minutesId } = await seedSignedMinutesWithFrozenEvidence(actor.user.id, actor.token);

    const signedRes = await request(app)
      .get(`/minutes/${minutesId}/signed-pdf`)
      .set('Authorization', `Bearer ${actor.token}`);
    expect(signedRes.status).toBe(200);

    const systemRes = await request(app)
      .get(`/minutes/${minutesId}/pdf`)
      .set('Authorization', `Bearer ${actor.token}`);
    expect(systemRes.status).toBe(200);

    const audits = await prisma.auditLog.findMany({
      where: { entity: 'Minutes', entityId: minutesId, action: 'DOWNLOAD' },
      orderBy: { sequence: 'asc' },
    });
    expect(audits).toHaveLength(2);
    expect(audits[0]?.after).toMatchObject({ kind: 'SIGNED_FILE', sha256: SIGNED_PDF_SHA256 });
  }, 5_000);

  it('audits every concurrent download once each', async () => {
    const actor = await createActor(['COMMITTEE_MEMBER']);
    const { minutesId } = await seedSignedMinutesWithFrozenEvidence(actor.user.id, actor.token);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .get(`/minutes/${minutesId}/signed-pdf`)
          .set('Authorization', `Bearer ${actor.token}`)
          .responseType('blob'),
      ),
    );

    for (const res of responses) {
      expect(res.status).toBe(200);
      const body = Buffer.isBuffer(res.body) ? res.body : Buffer.from(res.body);
      expect(createHash('sha256').update(body).digest('hex')).toBe(SIGNED_PDF_SHA256);
    }

    const audits = await prisma.auditLog.findMany({
      where: { entity: 'Minutes', entityId: minutesId, action: 'DOWNLOAD' },
    });
    expect(audits).toHaveLength(5);
  }, 5_000);
});
