import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  hashPublicTestToken,
  seedPublicSurveyFixture,
} from '../http/public-survey-test-fixtures.js';
import { PrismaSurveyParticipationSummaryReader } from './prisma-survey-participation-summary-reader.js';

describe('PrismaSurveyParticipationSummaryReader Integration (PostgreSQL real, HU-039, T-039-01)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaSurveyParticipationSummaryReader(new PrismaUnitOfWork(prisma));
  const DAY = 24 * 60 * 60 * 1000;

  it('counts active invitations as pending and excludes revoked ones from invited', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, {
      suffix: 'sum-1',
      invitationStatus: 'SENT',
    });
    await prisma.invitation.create({
      data: {
        surveyId: fixture.surveyId,
        listMemberId: fixture.member2Id,
        tokenHash: hashPublicTestToken('revoked-token-sum-1-0123456789abcdef'),
        status: 'REVOKED',
        expiresAt: new Date(Date.now() + DAY),
        revokedAt: new Date(),
        createdBy: 'seed',
      },
    });

    const counts = await reader.getCounts(fixture.surveyId, new Date());

    expect(counts).toEqual({ invited: 1, answered: 0, pending: 1, expired: 0 });
  }, 5_000);

  it('treats an overdue active invitation and a stored expired one as expired', async () => {
    const overdue = await seedPublicSurveyFixture(prisma, {
      suffix: 'sum-2',
      invitationStatus: 'PENDING',
      invitationExpiresAt: new Date(Date.now() - DAY),
    });
    const stored = await seedPublicSurveyFixture(prisma, {
      suffix: 'sum-3',
      invitationStatus: 'EXPIRED',
      invitationExpiresAt: new Date(Date.now() - DAY),
    });

    expect(await reader.getCounts(overdue.surveyId, new Date())).toEqual({
      invited: 1,
      answered: 0,
      pending: 0,
      expired: 1,
    });
    expect(await reader.getCounts(stored.surveyId, new Date())).toEqual({
      invited: 1,
      answered: 0,
      pending: 0,
      expired: 1,
    });
  }, 5_000);

  it('counts a session link response without invitation as answered', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, {
      suffix: 'sum-4',
      invitationStatus: 'SENT',
    });
    await prisma.surveyResponse.create({
      data: {
        surveyId: fixture.surveyId,
        listMemberId: fixture.member2Id,
        channel: 'SESSION_LINK',
        respondentName: 'Persona Ficticia',
        respondentPosition: 'Cargo de prueba',
        declarationAccepted: true,
        submittedAt: new Date(),
      },
    });

    const counts = await reader.getCounts(fixture.surveyId, new Date());

    expect(counts).toEqual({ invited: 1, answered: 1, pending: 1, expired: 0 });
  }, 5_000);

  it('returns zeros for a survey without invitations or responses', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'sum-5' });
    await prisma.invitation.delete({ where: { id: fixture.invitationId } });

    expect(await reader.getCounts(fixture.surveyId, new Date())).toEqual({
      invited: 0,
      answered: 0,
      pending: 0,
      expired: 0,
    });
  }, 5_000);

  it('does not count an invited member as pending or expired after responding via session link', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, {
      suffix: 'sum-6',
      invitationStatus: 'SENT',
    });
    await prisma.surveyResponse.create({
      data: {
        surveyId: fixture.surveyId,
        listMemberId: fixture.member1Id,
        channel: 'SESSION_LINK',
        respondentName: 'Persona Ficticia',
        respondentPosition: 'Cargo de prueba',
        declarationAccepted: true,
        submittedAt: new Date(),
      },
    });

    const counts = await reader.getCounts(fixture.surveyId, new Date());

    expect(counts).toEqual({ invited: 1, answered: 1, pending: 0, expired: 0 });
  }, 5_000);
});
