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

function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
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

const ACTA_HTML_V1 =
  '<header><p>UNTRM · FISME · EPIS</p><img src="{{logo.url}}" /></header>' +
  '<h1>Acta {{minutes.number}}</h1>' +
  '<p>{{minutes.convenedBy}} · {{minutes.dateTime}} · {{minutes.modality}}</p>' +
  '<table><tbody><tr data-repeat="agenda"><td>{{agenda.number}}</td><td>{{agenda.item}}</td></tr></tbody></table>';

describe('GET /minutes/:id/pdf (PostgreSQL real, HU-047, T-047-08)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-minutes-pdf',
  });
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
        fileStorage: new InMemoryFileStorage(),
        pdfGenerator,
      });
    },
  });

  beforeEach(async () => {
    renderMock.mockClear();
    renderMock.mockImplementation(async ({ html }) => Buffer.from(`%PDF-1.4\n${html}`, 'utf8'));
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function seedActaTemplate(versionNumber = 1, html = ACTA_HTML_V1) {
    const template =
      (await prisma.template.findUnique({ where: { code: 'ACTA' } })) ??
      (await prisma.template.create({
        data: {
          code: 'ACTA',
          name: 'Acta de sesión',
          type: 'MINUTES',
          variables: ACTA_VARIABLES,
        },
      }));

    if (versionNumber > 1) {
      await prisma.templateVersion.updateMany({
        where: { templateId: template.id, status: 'PUBLISHED' },
        data: { status: 'OBSOLETE' },
      });
    }

    return prisma.templateVersion.create({
      data: {
        templateId: template.id,
        number: versionNumber,
        status: 'PUBLISHED',
        content: html,
        updatedBy: 'seed',
        publishedBy: 'seed',
        publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    });
  }

  async function createMinutesViaApi(token: string) {
    const fixture = await createSessionFixture(prisma);
    await createClosedSurveyRow(prisma, { sessionId: fixture.sessionId });
    const createRes = await request(app)
      .post(`/sessions/${fixture.sessionId}/minutes`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(createRes.status).toBe(201);
    return createRes.body as { id: string; number: string };
  }

  it('downloads the minutes as pdf with institutional headers and records a DOWNLOAD audit entry', async () => {
    await seedActaTemplate(1);
    const actor = await createActor(['COMMITTEE_MEMBER']);
    const minutes = await createMinutesViaApi(actor.token);

    const res = await request(app)
      .get(`/minutes/${minutes.id}/pdf`)
      .set('Authorization', `Bearer ${actor.token}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/pdf/);
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="acta-am-epis-.*-v1\.pdf"$/,
    );
    expect(res.headers['cache-control']).toBe('no-store');

    const bodyText = (res.body as Buffer).toString('utf8');
    expect(bodyText).toContain('UNTRM · FISME · EPIS');
    expect(bodyText).toContain(minutes.number);
    expect(bodyText).not.toContain('{{');

    const auditRows = await prisma.auditLog.findMany({
      where: { action: 'DOWNLOAD', entity: 'Minutes', entityId: minutes.id },
    });
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]?.after).toMatchObject({
      templateCode: 'ACTA',
      versionNumber: 1,
      number: minutes.number,
      status: 'DRAFT',
      templateVersion: 1,
      evidences: 0,
      omittedEvidences: 0,
    });
  }, 5_000);

  it('keeps using the template version captured on the minutes even after a newer version is published', async () => {
    await seedActaTemplate(1, '<p>VERSIÓN-UNO {{minutes.number}}</p>');
    const actor = await createActor(['COMMITTEE_MEMBER']);
    const minutes = await createMinutesViaApi(actor.token);

    await seedActaTemplate(2, '<p>VERSIÓN-DOS {{minutes.number}}</p>');

    const res = await request(app)
      .get(`/minutes/${minutes.id}/pdf`)
      .set('Authorization', `Bearer ${actor.token}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('-v1.pdf');
    const bodyText = (res.body as Buffer).toString('utf8');
    expect(bodyText).toContain('VERSIÓN-UNO');
    expect(bodyText).not.toContain('VERSIÓN-DOS');
  }, 5_000);

  it('returns 400 for an overlong id or an unknown query parameter', async () => {
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const oversized = await request(app)
      .get(`/minutes/${'a'.repeat(65)}/pdf`)
      .set('Authorization', `Bearer ${actor.token}`);
    expect(oversized.status).toBe(400);

    const unknownQuery = await request(app)
      .get('/minutes/min-1/pdf?extra=1')
      .set('Authorization', `Bearer ${actor.token}`);
    expect(unknownQuery.status).toBe(400);
  }, 5_000);

  it('returns 401 without authentication', async () => {
    const res = await request(app).get('/minutes/min-1/pdf');
    expect(res.status).toBe(401);
  }, 5_000);

  it('returns 403 when the actor lacks documento.descargar', async () => {
    const actor = await createActor(['TEACHER']);

    const res = await request(app)
      .get('/minutes/min-1/pdf')
      .set('Authorization', `Bearer ${actor.token}`);

    expect(res.status).toBe(403);
  }, 5_000);

  it('returns 404 when the minutes do not exist', async () => {
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .get('/minutes/missing-min/pdf')
      .set('Authorization', `Bearer ${actor.token}`);

    expect(res.status).toBe(404);
  }, 5_000);

  it('rejects a second concurrent download of the same user with 409', async () => {
    await seedActaTemplate(1);
    const actor = await createActor(['COMMITTEE_MEMBER']);
    const minutes = await createMinutesViaApi(actor.token);

    const deferred = createDeferred<Buffer>();
    renderMock.mockImplementationOnce(() => deferred.promise);

    const firstReq = request(app)
      .get(`/minutes/${minutes.id}/pdf`)
      .set('Authorization', `Bearer ${actor.token}`)
      .then((res) => res);

    await vi.waitFor(() => {
      expect(renderMock).toHaveBeenCalledTimes(1);
    });

    const secondRes = await request(app)
      .get(`/minutes/${minutes.id}/pdf`)
      .set('Authorization', `Bearer ${actor.token}`);

    expect(secondRes.status).toBe(409);

    deferred.resolve(Buffer.from('%PDF-1.4\nConcurrent OK', 'utf8'));
    const firstRes = await firstReq;
    expect(firstRes.status).toBe(200);

    const auditRows = await prisma.auditLog.findMany({
      where: { action: 'DOWNLOAD', entity: 'Minutes', entityId: minutes.id },
    });
    expect(auditRows).toHaveLength(1);
  }, 5_000);
});
