import {
  EVIDENCE_MAX_BYTES,
  EVIDENCE_MAX_PER_SESSION,
  listSessionEvidencesResponseSchema,
  sessionEvidenceDtoSchema,
} from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { computeSha256 } from '../../../../shared/storage/file-hash.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

function jpeg(size: number): Buffer {
  const content = Buffer.alloc(size, 0x22);
  content[0] = 0xff;
  content[1] = 0xd8;
  content[2] = 0xff;
  return content;
}

function pdf(): Buffer {
  return Buffer.from('%PDF-1.4\n% evidencia de prueba\n');
}

const QUERY = 'kind=PHOTO&description=Foto%20de%20la%20reuni%C3%B3n&fileName=foto.jpg';

describe('POST & GET /sessions/:id/evidences (PostgreSQL real, HU-041, RF-041, RNF-009, RNF-013)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-session-evidences-routes',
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

  function upload(token: string, sessionId: string, body: Buffer, mime: string, query = QUERY) {
    return request(app)
      .post(`/sessions/${sessionId}/evidences?${query}`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', mime)
      .send(body);
  }

  it('uploads a 2 MB jpeg and returns the stored evidence with its hash (CA1)', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const content = jpeg(2 * 1024 * 1024);

    const res = await upload(member.token, sessionId, content, 'image/jpeg');

    expect(res.status).toBe(201);
    const dto = sessionEvidenceDtoSchema.parse(res.body);
    expect(dto).toMatchObject({
      sessionId,
      kind: 'PHOTO',
      description: 'Foto de la reunión',
      fileName: 'foto.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: content.length,
      sha256: computeSha256(content),
      uploadedById: member.user.id,
    });
    expect(fileStorage.size).toBe(1);
    expect(await prisma.evidence.count({ where: { sessionId } })).toBe(1);
    const audit = await prisma.auditLog.findMany({
      where: { entity: 'Evidence', entityId: dto.id },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0]?.action).toBe('CREATE');
  }, 5_000);

  it('uploads a pdf and lists the evidences in order', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const first = await upload(member.token, sessionId, jpeg(1024), 'image/jpeg');
    const second = await upload(
      member.token,
      sessionId,
      pdf(),
      'application/pdf',
      'kind=PDF&description=Lista%20firmada&fileName=lista.pdf',
    );
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    const list = await request(app)
      .get(`/sessions/${sessionId}/evidences`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(list.status).toBe(200);
    const parsed = listSessionEvidencesResponseSchema.parse(list.body);
    expect(parsed.items.map((item) => item.fileName)).toEqual(['foto.jpg', 'lista.pdf']);
  }, 5_000);

  it('lists an empty array for a session without evidences', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .get(`/sessions/${sessionId}/evidences`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(200);
    expect(listSessionEvidencesResponseSchema.parse(res.body)).toEqual({ items: [] });
  }, 5_000);

  it('accepts the minimum valid metadata (one character each)', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await upload(
      member.token,
      sessionId,
      jpeg(64),
      'image/jpeg',
      'kind=SCREENSHOT&description=a&fileName=a',
    );

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ description: 'a', fileName: 'a', kind: 'SCREENSHOT' });
  }, 5_000);

  it('rejects an executable with 400 and stores nothing (CA2)', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await upload(
      member.token,
      sessionId,
      Buffer.from('MZ-ejecutable'),
      'application/x-msdownload',
      'kind=PDF&description=Virus&fileName=virus.exe',
    );

    expect(res.status).toBe(400);
    expect(fileStorage.size).toBe(0);
    expect(await prisma.evidence.count()).toBe(0);
  }, 5_000);

  it('rejects a body over 10 MB with 400 (CA2)', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await upload(member.token, sessionId, jpeg(EVIDENCE_MAX_BYTES + 1), 'image/jpeg');

    expect(res.status).toBe(400);
    expect(fileStorage.size).toBe(0);
  }, 5_000);

  it('rejects an empty body, a fake jpeg and a kind that does not match the file', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const empty = await request(app)
      .post(`/sessions/${sessionId}/evidences?${QUERY}`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', 'image/jpeg');
    const fake = await upload(member.token, sessionId, Buffer.from('no-soy-jpeg'), 'image/jpeg');
    const mismatch = await upload(
      member.token,
      sessionId,
      jpeg(64),
      'image/jpeg',
      'kind=PDF&description=Nope&fileName=a.jpg',
    );

    expect(empty.status).toBe(400);
    expect(fake.status).toBe(400);
    expect(mismatch.status).toBe(400);
    expect(fileStorage.size).toBe(0);
  }, 5_000);

  it.each([
    ['unknown field', `${QUERY}&extra=1`],
    ['empty description', 'kind=PHOTO&description=&fileName=foto.jpg'],
    ['over-long description', `kind=PHOTO&description=${'x'.repeat(301)}&fileName=foto.jpg`],
    ['path traversal in the name', 'kind=PHOTO&description=Foto&fileName=..%2Fsecreto.jpg'],
    ['unknown kind', 'kind=LINK&description=Foto&fileName=foto.jpg'],
    ['missing kind', 'description=Foto&fileName=foto.jpg'],
  ])(
    'rejects the query with %s',
    async (_label, query) => {
      const { sessionId } = await createSessionFixture(prisma);
      const member = await createActor(['COMMITTEE_MEMBER']);

      const res = await upload(member.token, sessionId, jpeg(64), 'image/jpeg', query);

      expect(res.status).toBe(400);
      expect(fileStorage.size).toBe(0);
    },
    5_000,
  );

  it('returns 400 for an over-long session id and for an unknown query on GET', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const longId = await request(app)
      .get(`/sessions/${'x'.repeat(65)}/evidences`)
      .set('Authorization', `Bearer ${member.token}`);
    const { sessionId } = await createSessionFixture(prisma);
    const unknownQuery = await request(app)
      .get(`/sessions/${sessionId}/evidences?page=1`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(longId.status).toBe(400);
    expect(unknownQuery.status).toBe(400);
  }, 5_000);

  it('returns 401 without a session', async () => {
    const { sessionId } = await createSessionFixture(prisma);

    const post = await request(app)
      .post(`/sessions/${sessionId}/evidences?${QUERY}`)
      .set('Content-Type', 'image/jpeg')
      .send(jpeg(64));
    const get = await request(app).get(`/sessions/${sessionId}/evidences`);

    expect(post.status).toBe(401);
    expect(get.status).toBe(401);
  }, 5_000);

  it('returns 403 without sesion.editar and does not read the body', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const director = await createActor(['PROGRAM_DIRECTOR']);
    const nobody = await createActor([]);

    const asDirector = await upload(director.token, sessionId, jpeg(64), 'image/jpeg');
    const asNobody = await upload(nobody.token, sessionId, jpeg(64), 'image/jpeg');

    expect(asDirector.status).toBe(403);
    expect(asNobody.status).toBe(403);
    expect(fileStorage.size).toBe(0);
    expect(await prisma.evidence.count()).toBe(0);
  }, 5_000);

  it('returns 403 on GET without sesion.ver', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const nobody = await createActor([]);

    const res = await request(app)
      .get(`/sessions/${sessionId}/evidences`)
      .set('Authorization', `Bearer ${nobody.token}`);

    expect(res.status).toBe(403);
  }, 5_000);

  it('returns 404 for an unknown session', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const post = await upload(member.token, 'missing-session', jpeg(64), 'image/jpeg');
    const get = await request(app)
      .get('/sessions/missing-session/evidences')
      .set('Authorization', `Bearer ${member.token}`);

    expect(post.status).toBe(404);
    expect(get.status).toBe(404);
    expect(fileStorage.size).toBe(0);
  }, 5_000);

  it('returns 409 when a linked process is closed', async () => {
    const { sessionId } = await createSessionFixture(prisma, { executionStatus: 'CLOSED' });
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await upload(member.token, sessionId, jpeg(64), 'image/jpeg');

    expect(res.status).toBe(409);
    expect(fileStorage.size).toBe(0);
  }, 5_000);

  it('returns 409 when the session reached the evidence limit', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);
    for (let index = 0; index < EVIDENCE_MAX_PER_SESSION; index += 1) {
      await prisma.evidence.create({
        data: {
          session: { connect: { id: sessionId } },
          kind: 'PHOTO',
          fileName: `f${index}.jpg`,
          description: 'Foto',
          uploadedBy: member.user.id,
          storedFile: {
            create: {
              provider: 'memory',
              publicId: `session-evidences/seed-${index}`,
              url: `https://files.example.test/${index}.jpg`,
              mimeType: 'image/jpeg',
              sizeBytes: 10,
              sha256: 'd'.repeat(64),
            },
          },
        },
      });
    }

    const res = await upload(member.token, sessionId, jpeg(64), 'image/jpeg');

    expect(res.status).toBe(409);
    expect(fileStorage.size).toBe(0);
  }, 5_000);
});
