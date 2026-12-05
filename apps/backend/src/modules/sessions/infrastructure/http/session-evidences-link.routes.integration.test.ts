import { EVIDENCE_MAX_PER_SESSION, sessionEvidenceDtoSchema } from '@sigoa/shared';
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
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const LINK = { url: 'https://meet.example.test/grabacion', description: 'Grabación de la reunión' };

describe('POST /sessions/:id/evidences/links (PostgreSQL real, HU-041, RF-041, RNF-009)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-session-evidence-links',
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

  function addLink(token: string, sessionId: string, body: unknown) {
    return request(app)
      .post(`/sessions/${sessionId}/evidences/links`)
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);
  }

  it('registers a link, lists it and audits the creation', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await addLink(member.token, sessionId, LINK);

    expect(res.status).toBe(201);
    const dto = sessionEvidenceDtoSchema.parse(res.body);
    expect(dto).toMatchObject({
      sessionId,
      kind: 'LINK',
      url: LINK.url,
      description: LINK.description,
      fileName: null,
      sha256: null,
      uploadedById: member.user.id,
    });
    expect(fileStorage.size).toBe(0);
    const list = await request(app)
      .get(`/sessions/${sessionId}/evidences`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(list.body.items.map((item: { id: string }) => item.id)).toEqual([dto.id]);
    const audit = await prisma.auditLog.findMany({
      where: { entity: 'Evidence', entityId: dto.id },
    });
    expect(audit.map((entry) => entry.action)).toEqual(['CREATE']);
  }, 5_000);

  it('deletes a link evidence through DELETE /evidences/:id', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const created = await addLink(member.token, sessionId, LINK);

    const res = await request(app)
      .delete(`/evidences/${created.body.id}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(204);
    expect(await prisma.evidence.count({ where: { sessionId } })).toBe(0);
  }, 5_000);

  it('rejects invalid links, missing fields, unknown fields and a long description with 400', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const bodies: unknown[] = [
      { ...LINK, url: 'javascript:alert(1)' },
      { ...LINK, url: 'ftp://example.test/a' },
      { ...LINK, url: 'no es un enlace' },
      { ...LINK, url: `https://example.test/${'a'.repeat(2048)}` },
      { url: LINK.url },
      { description: LINK.description },
      { ...LINK, description: ' ' },
      { ...LINK, description: 'x'.repeat(301) },
      { ...LINK, kind: 'LINK' },
      {},
    ];

    for (const body of bodies) {
      const res = await addLink(member.token, sessionId, body);
      expect(res.status, JSON.stringify(body).slice(0, 80)).toBe(400);
    }
    expect(await prisma.evidence.count()).toBe(0);
  }, 5_000);

  it('returns 401 without a session and 403 without sesion.editar', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const director = await createActor(['PROGRAM_DIRECTOR']);

    const anonymous = await request(app).post(`/sessions/${sessionId}/evidences/links`).send(LINK);
    const forbidden = await addLink(director.token, sessionId, LINK);

    expect(anonymous.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(await prisma.evidence.count()).toBe(0);
  }, 5_000);

  it('returns 404 for an unknown session and 409 for a closed process', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { sessionId: closedSessionId } = await createSessionFixture(prisma, {
      executionStatus: 'CLOSED',
    });

    const missing = await addLink(member.token, 'missing-session', LINK);
    const closed = await addLink(member.token, closedSessionId, LINK);

    expect(missing.status).toBe(404);
    expect(closed.status).toBe(409);
  }, 5_000);

  it('returns 409 when the session reached the evidence limit', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    await prisma.evidence.createMany({
      data: Array.from({ length: EVIDENCE_MAX_PER_SESSION }, (_unused, index) => ({
        sessionId,
        kind: 'LINK' as const,
        linkUrl: `https://example.test/${index}`,
        description: 'Enlace',
        uploadedBy: member.user.id,
      })),
    });

    const res = await addLink(member.token, sessionId, LINK);

    expect(res.status).toBe(409);
    expect(await prisma.evidence.count({ where: { sessionId } })).toBe(EVIDENCE_MAX_PER_SESSION);
  }, 10_000);
});
