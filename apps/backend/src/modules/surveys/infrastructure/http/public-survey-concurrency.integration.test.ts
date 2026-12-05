import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { RESPONDENT_NOT_ELIGIBLE_MESSAGE } from '../../domain/errors/respondent-not-eligible-error.js';
import { hashPublicTestToken, seedPublicSurveyFixture } from './public-survey-test-fixtures.js';

describe('Public survey 50 concurrent responses (PostgreSQL real, HU-038, T-038-19, RNF-019)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-public-load-50',
    RATE_LIMIT_PUBLIC_MAX: 1000,
    RATE_LIMIT_GENERAL_MAX: 1000,
  });

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        dbProvider: uow,
        env,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('handles 50 simultaneous responses (25 by invitation + 25 by session link) without errors', async () => {
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'load50' });

    const extraCount = 48;
    const stakeholdersData = Array.from({ length: extraCount }, (_, idx) => {
      const n = idx + 3;
      const dni = String(30000000 + n);
      return {
        id: `stk-load-${n}`,
        kind: 'PERSON' as const,
        fullName: `Participante ${n}`,
        dni,
        email: `part${n}@example.com`,
        position: 'Egresado',
        status: 'ACTIVE' as const,
        createdBy: 'user-1',
      };
    });
    await prisma.stakeholder.createMany({ data: stakeholdersData });

    const membersData = stakeholdersData.map((s, idx) => ({
      id: `mem-load-${idx + 3}`,
      listId: seeded.listId,
      stakeholderId: s.id,
      fullName: s.fullName,
      email: s.email,
      position: s.position,
      createdBy: 'user-1',
    }));
    await prisma.stakeholderListMember.createMany({ data: membersData });

    const invitationTokens: string[] = [seeded.invitationToken];
    const invitationRows = Array.from({ length: 24 }, (_, idx) => {
      const n = idx + 2;
      const token = `load50-inv-token-${String(n).padStart(2, '0')}-0123456789abcdef`;
      invitationTokens.push(token);
      return {
        id: `inv-load-${n}`,
        surveyId: seeded.surveyId,
        listMemberId: `mem-load-${n === 2 ? '1' : n}`,
        tokenHash: hashPublicTestToken(token),
        status: 'SENT' as const,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        sentAt: new Date(),
        sendCount: 1,
        createdBy: 'user-1',
      };
    });
    // Use member2Id for index 0 (n=2) and mem-load-3..25 for the remaining 23 invitations
    invitationRows[0]!.listMemberId = seeded.member2Id;
    for (let i = 1; i < invitationRows.length; i += 1) {
      invitationRows[i]!.listMemberId = `mem-load-${i + 2}`;
    }
    await prisma.invitation.createMany({ data: invitationRows });

    // Remaining 25 members (mem-load-26 .. mem-load-50) respond via session link
    const sessionRespondents = Array.from({ length: 25 }, (_, idx) => {
      const n = idx + 26;
      return {
        fullName: `Participante ${n}`,
        dni: String(30000000 + n),
        position: 'Egresado',
      };
    });

    const invitationFlows = invitationTokens.map(async (token) => {
      const getRes = await request(app).get(`/public/surveys/${token}`);
      expect(getRes.status).toBe(200);

      const postRes = await request(app)
        .post(`/public/surveys/${token}/responses`)
        .send({
          declarationAccepted: true,
          answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
        });
      return postRes.status;
    });

    const sessionFlows = sessionRespondents.map(async (respondent) => {
      const getRes = await request(app).get(`/public/session-surveys/${seeded.sessionLinkToken}`);
      expect(getRes.status).toBe(200);

      const postRes = await request(app)
        .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
        .send({
          declarationAccepted: true,
          respondent,
          answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
        });
      return postRes.status;
    });

    const statuses = await Promise.all([...invitationFlows, ...sessionFlows]);

    expect(statuses).toHaveLength(50);
    expect(statuses.every((status) => status === 201)).toBe(true);
    expect(await prisma.surveyResponse.count({ where: { surveyId: seeded.surveyId } })).toBe(50);
    expect(
      await prisma.invitation.count({
        where: { surveyId: seeded.surveyId, status: 'ANSWERED' },
      }),
    ).toBe(25);
  }, 15_000);

  it('lets exactly one institution response win under concurrent session-link submissions', async () => {
    for (let round = 0; round < 5; round += 1) {
      const seeded = await seedPublicSurveyFixture(prisma, { suffix: `inst-${round}` });
      const repDni = `7000090${round}`;
      await prisma.stakeholder.create({
        data: {
          id: `stk-inst-${round}`,
          kind: 'INSTITUTION',
          fullName: `Tech Amazonas ${round} SAC`,
          ruc: `2012345678${round}`,
          status: 'ACTIVE',
          createdBy: 'user-1',
        },
      });
      await prisma.stakeholderListMember.create({
        data: {
          id: `mem-inst-${round}`,
          listId: seeded.listId,
          stakeholderId: `stk-inst-${round}`,
          fullName: `Tech Amazonas ${round} SAC`,
          institution: `Tech Amazonas ${round} SAC`,
          representative: 'Carlos Mendoza',
          representativeDni: repDni,
          position: 'Gerencia TI',
          createdBy: 'user-1',
        },
      });

      const responses = await Promise.all(
        Array.from({ length: 4 }, (_, idx) =>
          request(app)
            .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
            .send({
              declarationAccepted: true,
              respondent: {
                fullName: `Carlos Mendoza ${idx}`,
                dni: repDni,
                position: 'Gerente TI',
              },
              answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
            }),
        ),
      );

      const created = responses.filter((res) => res.status === 201);
      const rejected = responses.filter((res) => res.status === 403);

      expect(created).toHaveLength(1);
      expect(rejected).toHaveLength(3);
      for (const rej of rejected) {
        expect((rej.body as { error?: { message?: string } }).error?.message).toBe(
          RESPONDENT_NOT_ELIGIBLE_MESSAGE,
        );
      }
      expect(
        await prisma.surveyResponse.count({
          where: { surveyId: seeded.surveyId, listMemberId: `mem-inst-${round}` },
        }),
      ).toBe(1);
    }
  }, 5_000);
});
