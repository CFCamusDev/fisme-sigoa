import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedPublicSurveyFixture } from '../http/public-survey-test-fixtures.js';
import { PrismaSurveyParticipationReader } from './prisma-survey-participation-reader.js';

describe('PrismaSurveyParticipationReader Integration (PostgreSQL real, HU-038, T-038-33)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const reader = new PrismaSurveyParticipationReader(uow);

  it('counts responses from both channels for the target survey only', async () => {
    const target = await seedPublicSurveyFixture(prisma, { suffix: 'part-1' });
    const other = await seedPublicSurveyFixture(prisma, {
      suffix: 'part-2',
      dni1: '22345678',
      dni2: '27654321',
    });

    expect(await reader.countAnswered(target.surveyId)).toBe(0);

    await prisma.surveyResponse.create({
      data: {
        surveyId: target.surveyId,
        listMemberId: target.member1Id,
        channel: 'INVITATION',
        invitationId: target.invitationId,
        declarationAccepted: true,
        submittedAt: new Date(),
      },
    });
    await prisma.surveyResponse.create({
      data: {
        surveyId: target.surveyId,
        listMemberId: target.member2Id,
        channel: 'SESSION_LINK',
        respondentName: 'Mateo Quispe',
        respondentPosition: 'Arquitecto',
        declarationAccepted: true,
        submittedAt: new Date(),
      },
    });
    await prisma.surveyResponse.create({
      data: {
        surveyId: other.surveyId,
        listMemberId: other.member1Id,
        channel: 'INVITATION',
        invitationId: other.invitationId,
        declarationAccepted: true,
        submittedAt: new Date(),
      },
    });

    expect(await reader.countAnswered(target.surveyId)).toBe(2);
    expect(await reader.countAnswered(other.surveyId)).toBe(1);
  }, 5_000);
});
