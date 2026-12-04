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

describe('Minutes review routes (PostgreSQL real, HU-044, RF-044, RNF-009)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-minutes-review-routes',
  });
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
        fileStorage: new InMemoryFileStorage(),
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
  async function createDraftMinutes(token: string, sessionDate = '2026-06-15') {
    await ensureActaTemplate();
    startMinute += 1;
    const fixture = await createSessionFixture(prisma, {
      startTime: `10:${String(startMinute).padStart(2, '0')}`,
    });
    await prisma.session.update({
      where: { id: fixture.sessionId },
      data: { sessionDate: new Date(`${sessionDate}T00:00:00.000Z`) },
    });
    await createClosedSurveyRow(prisma, { sessionId: fixture.sessionId });
    const res = await request(app)
      .post(`/sessions/${fixture.sessionId}/minutes`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(res.status).toBe(201);
    const dto = minutesDtoSchema.parse(res.body);
    const row = await prisma.minutes.findUniqueOrThrow({ where: { id: dto.id } });
    return { dto, fixture, programId: row.programId };
  }

  async function seedCommittee(params: {
    programId: string;
    periodStart: string;
    periodEnd: string;
    members: { fullName: string; degree: string; position: 'PRESIDENT' | 'MEMBER' }[];
  }) {
    await prisma.qualityCommittee.create({
      data: {
        id: randomUUID(),
        programId: params.programId,
        periodStart: new Date(`${params.periodStart}T00:00:00.000Z`),
        periodEnd: new Date(`${params.periodEnd}T00:00:00.000Z`),
        createdBy: 'seed-user',
        members: {
          create: params.members.map((member) => ({
            id: randomUUID(),
            fullName: member.fullName,
            degree: member.degree,
            position: member.position,
            userId: null,
            createdBy: 'seed-user',
          })),
        },
      },
    });
  }

  const postReview = (token: string, id: string) =>
    request(app).post(`/minutes/${id}/review`).set('Authorization', `Bearer ${token}`);

  const postReturn = (token: string, id: string) =>
    request(app).post(`/minutes/${id}/return`).set('Authorization', `Bearer ${token}`);

  describe('POST /minutes/:id/review', () => {
    it('submits a draft minutes for review and freezes signers', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);
      const { dto, programId } = await createDraftMinutes(member.token, '2026-06-15');
      await seedCommittee({
        programId,
        periodStart: '2026-01-01',
        periodEnd: '2026-12-31',
        members: [
          { fullName: 'Ing. Carlos Vega', degree: 'Ing.', position: 'MEMBER' },
          { fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' },
        ],
      });
      await seedCommittee({
        programId,
        periodStart: '2027-01-01',
        periodEnd: '2027-12-31',
        members: [{ fullName: 'Dr. Otro Comité', degree: 'Dr.', position: 'PRESIDENT' }],
      });

      const res = await postReview(member.token, dto.id).send({
        expectedUpdatedAt: dto.updatedAt,
      });

      expect(res.status).toBe(200);
      const updated = minutesDtoSchema.parse(res.body);
      expect(updated.status).toBe('IN_REVIEW');
      expect(updated.returnComment).toBeNull();
      expect(updated.reviewSnapshot?.signers).toEqual([
        { fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' },
        { fullName: 'Ing. Carlos Vega', degree: 'Ing.', position: 'MEMBER' },
      ]);
      expect(updated.reviewSnapshot?.evidences).toEqual([]);
      expect(updated.reviewSnapshot?.omittedEvidenceCount).toBe(0);

      const audit = await prisma.auditLog.findFirst({
        where: { entity: 'Minutes', entityId: dto.id, action: 'STATE_CHANGE' },
      });
      expect(audit).not.toBeNull();
    }, 5_000);

    it('accepts incomplete but valid committee with only a president and no prior comment', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);
      const { dto, programId } = await createDraftMinutes(member.token, '2026-06-15');
      await seedCommittee({
        programId,
        periodStart: '2026-01-01',
        periodEnd: '2026-12-31',
        members: [{ fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
      });

      const res = await postReview(member.token, dto.id).send({
        expectedUpdatedAt: dto.updatedAt,
      });

      expect(res.status).toBe(200);
      const parsed: MinutesDto = minutesDtoSchema.parse(res.body);
      expect(parsed.reviewSnapshot?.signers).toHaveLength(1);
    }, 5_000);

    it('rejects invalid input (400), unauthenticated (401), forbidden (403) and missing minutes (404)', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);
      const teacher = await createActor(['TEACHER']);
      const { dto } = await createDraftMinutes(member.token);

      expect(
        (await postReview(member.token, dto.id).send({ expectedUpdatedAt: 'invalid' })).status,
      ).toBe(400);
      expect(
        (
          await postReview(member.token, dto.id).send({
            expectedUpdatedAt: dto.updatedAt,
            extra: true,
          })
        ).status,
      ).toBe(400);

      expect((await request(app).post(`/minutes/${dto.id}/review`).send({})).status).toBe(401);
      expect(
        (await postReview(teacher.token, dto.id).send({ expectedUpdatedAt: dto.updatedAt })).status,
      ).toBe(403);
      expect(
        (await postReview(member.token, 'missing-id').send({ expectedUpdatedAt: dto.updatedAt }))
          .status,
      ).toBe(404);
    }, 5_000);

    it('returns 409 when no committee is in force, status is not DRAFT, updatedAt is stale, or execution is closed', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);
      const { dto, fixture, programId } = await createDraftMinutes(member.token, '2026-06-15');

      // Sin comité vigente
      expect(
        (await postReview(member.token, dto.id).send({ expectedUpdatedAt: dto.updatedAt })).status,
      ).toBe(409);

      await seedCommittee({
        programId,
        periodStart: '2026-01-01',
        periodEnd: '2026-12-31',
        members: [{ fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
      });

      // Stale updatedAt
      expect(
        (
          await postReview(member.token, dto.id).send({
            expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
          })
        ).status,
      ).toBe(409);

      // Ejecución cerrada
      await prisma.processExecution.update({
        where: { id: fixture.processExecutionId },
        data: { status: 'CLOSED' },
      });
      expect(
        (await postReview(member.token, dto.id).send({ expectedUpdatedAt: dto.updatedAt })).status,
      ).toBe(409);

      // Reabrimos y enviamos una vez; segundo envío recibe 409 por estado no Borrador
      await prisma.processExecution.update({
        where: { id: fixture.processExecutionId },
        data: { status: 'IN_PROGRESS' },
      });
      const first = await postReview(member.token, dto.id).send({
        expectedUpdatedAt: dto.updatedAt,
      });
      expect(first.status).toBe(200);
      const after = minutesDtoSchema.parse(first.body);
      expect(
        (await postReview(member.token, dto.id).send({ expectedUpdatedAt: after.updatedAt }))
          .status,
      ).toBe(409);
    }, 5_000);

    it('lets exactly one of N simultaneous submissions win across 3 rounds', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);

      for (let round = 0; round < ROUNDS; round += 1) {
        const { dto, programId } = await createDraftMinutes(member.token, '2026-06-15');
        await seedCommittee({
          programId,
          periodStart: '2026-01-01',
          periodEnd: '2026-12-31',
          members: [{ fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
        });

        const responses = await Promise.all(
          Array.from({ length: CONCURRENCY }, () =>
            postReview(member.token, dto.id).send({ expectedUpdatedAt: dto.updatedAt }),
          ),
        );

        const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
        expect(statuses).toEqual([200, 409, 409, 409, 409]);
        expect(
          await prisma.auditLog.count({
            where: { entity: 'Minutes', entityId: dto.id, action: 'STATE_CHANGE' },
          }),
        ).toBe(1);
      }
    }, 5_000);
  });

  describe('POST /minutes/:id/return', () => {
    async function createInReviewMinutes(token: string) {
      const { dto, fixture, programId } = await createDraftMinutes(token, '2026-06-15');
      await seedCommittee({
        programId,
        periodStart: '2026-01-01',
        periodEnd: '2026-12-31',
        members: [{ fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
      });
      const res = await postReview(token, dto.id).send({ expectedUpdatedAt: dto.updatedAt });
      expect(res.status).toBe(200);
      return { dto: minutesDtoSchema.parse(res.body), fixture };
    }

    it('returns minutes in review to draft with a comment and clears the snapshot', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);
      const { dto } = await createInReviewMinutes(member.token);

      const res = await postReturn(member.token, dto.id).send({
        expectedUpdatedAt: dto.updatedAt,
        comment: '  Revisar el acuerdo 2  ',
      });

      expect(res.status).toBe(200);
      const returned = minutesDtoSchema.parse(res.body);
      expect(returned.status).toBe('DRAFT');
      expect(returned.reviewSnapshot).toBeNull();
      expect(returned.returnComment).toBe('Revisar el acuerdo 2');

      expect(
        await prisma.auditLog.count({
          where: { entity: 'Minutes', entityId: dto.id, action: 'STATE_CHANGE' },
        }),
      ).toBe(2);
    }, 5_000);

    it('rejects invalid input (400), unauthenticated (401), forbidden (403) and missing minutes (404)', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);
      const teacher = await createActor(['TEACHER']);
      const { dto } = await createInReviewMinutes(member.token);

      expect(
        (
          await postReturn(member.token, dto.id).send({
            expectedUpdatedAt: dto.updatedAt,
            comment: '',
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await postReturn(member.token, dto.id).send({
            expectedUpdatedAt: dto.updatedAt,
            comment: '   ',
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await postReturn(member.token, dto.id).send({
            expectedUpdatedAt: dto.updatedAt,
            comment: 'a'.repeat(1001),
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await postReturn(member.token, dto.id).send({
            expectedUpdatedAt: dto.updatedAt,
            comment: 'Válido',
            extra: true,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await postReturn(member.token, dto.id).send({
            expectedUpdatedAt: 'invalid',
            comment: 'Válido',
          })
        ).status,
      ).toBe(400);

      expect((await request(app).post(`/minutes/${dto.id}/return`).send({})).status).toBe(401);
      expect(
        (
          await postReturn(teacher.token, dto.id).send({
            expectedUpdatedAt: dto.updatedAt,
            comment: 'Válido',
          })
        ).status,
      ).toBe(403);
      expect(
        (
          await postReturn(member.token, 'missing-id').send({
            expectedUpdatedAt: dto.updatedAt,
            comment: 'Válido',
          })
        ).status,
      ).toBe(404);
    }, 5_000);

    it('returns 409 when status is not IN_REVIEW, updatedAt is stale, or execution is closed', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);
      const { dto: draftDto } = await createDraftMinutes(member.token, '2026-06-15');
      expect(
        (
          await postReturn(member.token, draftDto.id).send({
            expectedUpdatedAt: draftDto.updatedAt,
            comment: 'Motivo',
          })
        ).status,
      ).toBe(409);

      const { dto, fixture } = await createInReviewMinutes(member.token);
      expect(
        (
          await postReturn(member.token, dto.id).send({
            expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
            comment: 'Motivo',
          })
        ).status,
      ).toBe(409);

      await prisma.processExecution.update({
        where: { id: fixture.processExecutionId },
        data: { status: 'CLOSED' },
      });
      expect(
        (
          await postReturn(member.token, dto.id).send({
            expectedUpdatedAt: dto.updatedAt,
            comment: 'Motivo',
          })
        ).status,
      ).toBe(409);
    }, 5_000);

    it('lets exactly one of N simultaneous returns win across 3 rounds', async () => {
      const member = await createActor(['COMMITTEE_MEMBER']);

      for (let round = 0; round < ROUNDS; round += 1) {
        const { dto } = await createInReviewMinutes(member.token);

        const responses = await Promise.all(
          Array.from({ length: CONCURRENCY }, (_, index) =>
            postReturn(member.token, dto.id).send({
              expectedUpdatedAt: dto.updatedAt,
              comment: `Observación ${index}`,
            }),
          ),
        );

        const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
        expect(statuses).toEqual([200, 409, 409, 409, 409]);
        // 1 STATE_CHANGE por el envío + 1 STATE_CHANGE por la devolución ganadora = 2.
        expect(
          await prisma.auditLog.count({
            where: { entity: 'Minutes', entityId: dto.id, action: 'STATE_CHANGE' },
          }),
        ).toBe(2);
      }
    }, 5_000);
  });
});
