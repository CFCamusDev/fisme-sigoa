import { surveyDtoSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { seedPublicSurveyFixture } from './public-survey-test-fixtures.js';

describe('POST /surveys/:id/close with real participation (PostgreSQL real, HU-038, T-038-34)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-close-participation',
    RATE_LIMIT_PUBLIC_MAX: 100,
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
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const createPresident = () =>
    createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['PRESIDENTE_COMITE'],
    });

  async function addExtraMember(listId: string, suffix: string, dni: string): Promise<string> {
    const stakeholder = await prisma.stakeholder.create({
      data: {
        id: `stk-extra-${suffix}`,
        kind: 'PERSON',
        fullName: `Miembro ${suffix}`,
        dni,
        status: 'ACTIVE',
        createdBy: 'user-1',
      },
    });
    const member = await prisma.stakeholderListMember.create({
      data: {
        id: `mem-extra-${suffix}`,
        listId,
        stakeholderId: stakeholder.id,
        fullName: `Miembro ${suffix}`,
        createdBy: 'user-1',
      },
    });
    return member.id;
  }

  it('rejects closing with 2 responses and minimum 3 without a reason, and allows closing with reason', async () => {
    const president = await createPresident();
    const seeded = await seedPublicSurveyFixture(prisma, {
      suffix: 'close-2',
      minParticipation: 3,
    });

    await prisma.surveyResponse.createMany({
      data: [
        {
          id: 'resp-close-1',
          surveyId: seeded.surveyId,
          listMemberId: seeded.member1Id,
          channel: 'INVITATION',
          invitationId: seeded.invitationId,
          declarationAccepted: true,
          submittedAt: new Date(),
        },
        {
          id: 'resp-close-2',
          surveyId: seeded.surveyId,
          listMemberId: seeded.member2Id,
          channel: 'SESSION_LINK',
          respondentName: 'Mateo Quispe',
          respondentPosition: 'Arquitecto',
          declarationAccepted: true,
          submittedAt: new Date(),
        },
      ],
    });

    const rejected = await request(app)
      .post(`/surveys/${seeded.surveyId}/close`)
      .set('Authorization', `Bearer ${president.accessToken}`)
      .send({});

    expect(rejected.status).toBe(409);
    expect(rejected.body.error.details?.[0]?.path).toBe('reason');

    const closed = await request(app)
      .post(`/surveys/${seeded.surveyId}/close`)
      .set('Authorization', `Bearer ${president.accessToken}`)
      .send({ reason: 'Cierre extraordinario por término del periodo académico' });

    expect(closed.status).toBe(200);
    expect(surveyDtoSchema.parse(closed.body).status).toBe('CLOSED');
  }, 5_000);

  it('allows closing without reason when real responses reach minimum 3', async () => {
    const president = await createPresident();
    const seeded = await seedPublicSurveyFixture(prisma, {
      suffix: 'close-3',
      minParticipation: 3,
    });
    const member3Id = await addExtraMember(seeded.listId, 'c3', '11223344');

    await prisma.surveyResponse.createMany({
      data: [
        {
          id: 'resp-c3-1',
          surveyId: seeded.surveyId,
          listMemberId: seeded.member1Id,
          channel: 'INVITATION',
          invitationId: seeded.invitationId,
          declarationAccepted: true,
          submittedAt: new Date(),
        },
        {
          id: 'resp-c3-2',
          surveyId: seeded.surveyId,
          listMemberId: seeded.member2Id,
          channel: 'SESSION_LINK',
          respondentName: 'Mateo Quispe',
          respondentPosition: 'Arquitecto',
          declarationAccepted: true,
          submittedAt: new Date(),
        },
        {
          id: 'resp-c3-3',
          surveyId: seeded.surveyId,
          listMemberId: member3Id,
          channel: 'SESSION_LINK',
          respondentName: 'Miembro c3',
          respondentPosition: 'Docente',
          declarationAccepted: true,
          submittedAt: new Date(),
        },
      ],
    });

    const res = await request(app)
      .post(`/surveys/${seeded.surveyId}/close`)
      .set('Authorization', `Bearer ${president.accessToken}`)
      .send({});

    expect(res.status).toBe(200);
    expect(surveyDtoSchema.parse(res.body).status).toBe('CLOSED');
  }, 5_000);

  it('counts every response committed before the close under concurrent submissions', async () => {
    const president = await createPresident();
    const seeded = await seedPublicSurveyFixture(prisma, {
      suffix: 'close-race',
      minParticipation: 3,
    });
    await addExtraMember(seeded.listId, 'r3', '55667788');

    const submit = (dni: string, fullName: string) =>
      request(app)
        .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
        .send({
          declarationAccepted: true,
          respondent: { fullName, dni, position: 'Participante' },
          answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
        });

    const [r1, r2, r3, closeRes] = await Promise.all([
      submit('12345678', 'Lucía Paredes'),
      submit('87654321', 'Mateo Quispe'),
      submit('55667788', 'Miembro r3'),
      request(app)
        .post(`/surveys/${seeded.surveyId}/close`)
        .set('Authorization', `Bearer ${president.accessToken}`)
        .send({ reason: 'Cierre concurrente con respuestas en curso' }),
    ]);

    expect(closeRes.status).toBe(200);
    for (const r of [r1, r2, r3]) {
      expect([201, 404]).toContain(r.status);
    }

    const acceptedCount = [r1, r2, r3].filter((r) => r.status === 201).length;
    const storedCount = await prisma.surveyResponse.count({ where: { surveyId: seeded.surveyId } });
    expect(storedCount).toBe(acceptedCount);

    const closeAudit = await prisma.auditLog.findFirst({
      where: { entity: 'Survey', entityId: seeded.surveyId, action: 'STATE_CHANGE' },
      orderBy: { createdAt: 'desc' },
    });
    expect((closeAudit?.after as { answered?: number } | null)?.answered).toBe(storedCount);
  }, 5_000);
});
