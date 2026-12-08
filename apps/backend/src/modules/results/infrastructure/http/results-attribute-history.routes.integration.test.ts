import { attributeHistoryResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import type { PrismaClient } from '../../../../shared/prisma/generated/client.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createReviewedAttributeScenario } from '../../../../test/factories/attribute-results.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { seedDefaultParameters } from '../../../../test/factories/default-parameters.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const SNAPSHOT = {
  schemaVersion: 1,
  weights: { direct: 70, indirect: 30, source: 'PARAMETERS' },
  target: { value: 70, source: 'META_AG' },
  thresholds: [14],
  inputs: { directAchieved: 0, directEvaluated: 0, indirectAchieved: 0, indirectAnswered: 0 },
  measurementsConsidered: 0,
  surveysConsidered: 0,
  pendingMeasurements: 0,
};

interface ResultRow {
  readonly attributeId: string;
  readonly semesterId: string;
  readonly version: number;
  readonly combined: number;
  readonly target?: number;
  readonly direct?: number | null;
  readonly indirect?: number | null;
  readonly incomplete?: boolean;
}

async function insertResult(prisma: PrismaClient, row: ResultRow): Promise<void> {
  const target = row.target ?? 70;
  await prisma.attributeResult.create({
    data: {
      attributeId: row.attributeId,
      semesterId: row.semesterId,
      version: row.version,
      directAchievement: row.direct === undefined ? row.combined : row.direct,
      indirectAchievement: row.indirect === undefined ? row.combined : row.indirect,
      combinedAchievement: row.combined,
      target,
      meetsTarget: row.combined >= target,
      incomplete: row.incomplete ?? false,
      parametersSnapshot: SNAPSHOT,
      calculatedBy: 'actor-test',
      calculatedAt: new Date('2026-01-10T10:00:00.000Z'),
    },
  });
}

/** Semestres que no se solapan entre sí (restricción `semesters_no_overlap`). */
const SEMESTER_DATES = {
  '2024-I': ['2024-03-01', '2024-07-31'],
  '2024-II': ['2024-08-01', '2024-12-20'],
  '2025-I': ['2025-03-01', '2025-07-31'],
} as const;

async function createSemester(prisma: PrismaClient, code: keyof typeof SEMESTER_DATES) {
  const [start, end] = SEMESTER_DATES[code];
  return createSemesterFixture(prisma, {
    code,
    startDate: new Date(`${start}T00:00:00.000Z`),
    endDate: new Date(`${end}T00:00:00.000Z`),
  });
}

describe('GET /results/graduate-attributes/:attributeId/history (PostgreSQL real, HU-063, T-063-08)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-results-history',
  });
  const emailSender = new InMemoryEmailSender();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger: auditServices.auditLogger,
        dbProvider: unitOfWork,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
    await seedDefaultParameters(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const getHistory = (token: string, attributeId: string) =>
    request(app)
      .get(`/results/graduate-attributes/${encodeURIComponent(attributeId)}/history`)
      .set('Authorization', `Bearer ${token}`);

  it('returns the series of the attribute across semesters', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { attributeId } = await createReviewedAttributeScenario(prisma);
    const second = await createSemester(prisma, '2024-II');
    const first = await createSemester(prisma, '2024-I');
    const third = await createSemester(prisma, '2025-I');
    // Insertadas desordenadas: la respuesta sale en orden cronológico.
    await insertResult(prisma, {
      attributeId,
      semesterId: third.semesterId,
      version: 1,
      combined: 72,
    });
    await insertResult(prisma, {
      attributeId,
      semesterId: first.semesterId,
      version: 1,
      combined: 65,
    });
    await insertResult(prisma, {
      attributeId,
      semesterId: second.semesterId,
      version: 1,
      combined: 68,
      target: 75,
    });

    const response = await getHistory(member.token, attributeId);

    expect(response.status).toBe(200);
    const body = attributeHistoryResponseSchema.parse(response.body);
    expect(body.attributeId).toBe(attributeId);
    expect(
      body.points.map((point) => [point.semesterCode, point.combinedAchievement, point.target]),
    ).toEqual([
      ['2024-I', 65, 70],
      ['2024-II', 68, 75],
      ['2025-I', 72, 70],
    ]);
    expect(body.points.map((point) => point.meetsTarget)).toEqual([false, false, true]);
  }, 5_000);

  it('uses only the current version of a recalculated semester', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { attributeId } = await createReviewedAttributeScenario(prisma);
    const semester = await createSemester(prisma, '2024-I');
    await insertResult(prisma, {
      attributeId,
      semesterId: semester.semesterId,
      version: 1,
      combined: 50,
    });
    await insertResult(prisma, {
      attributeId,
      semesterId: semester.semesterId,
      version: 2,
      combined: 80,
    });

    const response = await getHistory(member.token, attributeId);

    expect(response.status).toBe(200);
    const body = attributeHistoryResponseSchema.parse(response.body);
    expect(body.points).toHaveLength(1);
    expect(body.points[0]).toMatchObject({ version: 2, combinedAchievement: 80 });
  }, 5_000);

  it('joins the series of the same code across catalog versions', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { attributeId } = await createReviewedAttributeScenario(prisma);
    const original = await prisma.graduateAttribute.findUniqueOrThrow({
      where: { id: attributeId },
      include: { version: true },
    });
    const nextVersion = await prisma.catalogVersion.create({
      data: {
        programId: original.version.programId,
        number: original.version.number + 1,
        status: 'HISTORICAL',
        basedOnVersionId: original.versionId,
        createdBy: 'SEED',
        updatedBy: 'SEED',
      },
    });
    const renewed = await prisma.graduateAttribute.create({
      data: {
        versionId: nextVersion.id,
        code: original.code,
        name: original.name,
        statement: original.statement,
        order: original.order,
      },
    });
    const early = await createSemester(prisma, '2024-I');
    const late = await createSemester(prisma, '2025-I');
    await insertResult(prisma, {
      attributeId,
      semesterId: early.semesterId,
      version: 1,
      combined: 60,
    });
    await insertResult(prisma, {
      attributeId: renewed.id,
      semesterId: late.semesterId,
      version: 1,
      combined: 75,
    });

    const response = await getHistory(member.token, renewed.id);

    expect(response.status).toBe(200);
    const body = attributeHistoryResponseSchema.parse(response.body);
    expect(body.attributeId).toBe(renewed.id);
    expect(body.points.map((point) => point.semesterCode)).toEqual(['2024-I', '2025-I']);
  }, 5_000);

  it('keeps an incomplete semester with missing measurements and returns no points without results', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { attributeId } = await createReviewedAttributeScenario(prisma);

    const empty = await getHistory(member.token, attributeId);
    expect(empty.status).toBe(200);
    expect(attributeHistoryResponseSchema.parse(empty.body).points).toEqual([]);

    const semester = await createSemester(prisma, '2024-I');
    await insertResult(prisma, {
      attributeId,
      semesterId: semester.semesterId,
      version: 1,
      combined: 40,
      direct: null,
      indirect: null,
      incomplete: true,
    });
    const response = await getHistory(member.token, attributeId);

    expect(response.status).toBe(200);
    expect(attributeHistoryResponseSchema.parse(response.body).points[0]).toMatchObject({
      directAchievement: null,
      indirectAchievement: null,
      incomplete: true,
    });
  }, 5_000);

  it('returns 400 for an oversized identifier or an unknown query parameter', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const auth = { Authorization: `Bearer ${member.token}` };

    const oversized = await getHistory(member.token, 'x'.repeat(65));
    const unknown = await request(app)
      .get('/results/graduate-attributes/ag-1/history')
      .query({ semester: '2026-I' })
      .set(auth);

    for (const response of [oversized, unknown]) {
      expect(response.status).toBe(400);
    }
  }, 5_000);

  it('returns 401 without token and 403 without resultado.ver', async () => {
    const unauthenticated = await request(app).get('/results/graduate-attributes/ag-1/history');
    expect(unauthenticated.status).toBe(401);

    const withoutRole = await createActor([]);
    const teacher = await createActor(['TEACHER']);
    for (const actor of [withoutRole, teacher]) {
      const forbidden = await getHistory(actor.token, 'ag-1');
      expect(forbidden.status).toBe(403);
    }
  }, 5_000);

  it('returns 404 for an unknown attribute', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await getHistory(member.token, 'unknown-attribute');

    expect(response.status).toBe(404);
  }, 5_000);
});
