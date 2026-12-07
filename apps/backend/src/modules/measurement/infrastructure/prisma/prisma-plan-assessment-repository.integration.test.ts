import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createPlanAssessmentExecutionFixture } from '../../../../test/factories/plan-assessments.js';
import { PrismaPlanAssessmentRepository } from './prisma-plan-assessment-repository.js';

describe('PrismaPlanAssessmentRepository', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaPlanAssessmentRepository(unitOfWork);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates once and returns the existing plan for the same execution', async () => {
    const fixture = await createPlanAssessmentExecutionFixture(prisma);

    const results = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        unitOfWork.run(() =>
          repository.createIfAbsent({
            executionId: fixture.executionId,
            semesterId: fixture.semesterId,
            catalogVersionId: fixture.catalogVersionId,
            createdBy: `actor-${index}`,
          }),
        ),
      ),
    );

    const createdCount = results.filter((result) => result.created).length;
    const planIds = new Set(results.map((result) => result.plan.id));

    expect(createdCount).toBe(1);
    expect(planIds.size).toBe(1);

    const found = await repository.findByExecution(fixture.executionId);
    expect(found?.id).toBe(results[0]?.plan.id);
  }, 5_000);

  it('locks the plan row', async () => {
    const fixture = await createPlanAssessmentExecutionFixture(prisma);
    const { plan } = await repository.createIfAbsent({
      executionId: fixture.executionId,
      semesterId: fixture.semesterId,
      catalogVersionId: fixture.catalogVersionId,
      createdBy: 'actor-1',
    });

    const locked = await unitOfWork.run(async () => {
      const row = await repository.findByIdForUpdate(plan.id);
      expect(row?.id).toBe(plan.id);
      return row;
    });

    expect(locked?.executionId).toBe(fixture.executionId);
  }, 5_000);

  it('maps null approval fields while in draft', async () => {
    const fixture = await createPlanAssessmentExecutionFixture(prisma);
    const { plan } = await repository.createIfAbsent({
      executionId: fixture.executionId,
      semesterId: fixture.semesterId,
      catalogVersionId: fixture.catalogVersionId,
      createdBy: 'actor-1',
    });

    expect(plan.status).toBe('DRAFT');
    expect(plan.approvedAt).toBeNull();
    expect(plan.approvedBy).toBeNull();

    const loaded = await repository.findById(plan.id);
    expect(loaded?.status).toBe('DRAFT');
    expect(loaded?.approvedAt).toBeNull();
    expect(loaded?.approvedBy).toBeNull();
  }, 5_000);

  it('rejects an approved plan without approval date', async () => {
    const fixture = await createPlanAssessmentExecutionFixture(prisma);

    await expect(
      prisma.planAssessment.create({
        data: {
          executionId: fixture.executionId,
          semesterId: fixture.semesterId,
          catalogVersionId: fixture.catalogVersionId,
          status: 'APPROVED',
          approvedBy: 'actor-approver',
          approvedAt: null,
          createdBy: 'actor-1',
        },
      }),
    ).rejects.toThrow(/plan_assessments_approval_consistency_check|check constraint/i);
  }, 5_000);

  it('approves a draft plan once', async () => {
    const fixture = await createPlanAssessmentExecutionFixture(prisma);
    const { plan } = await repository.createIfAbsent({
      executionId: fixture.executionId,
      semesterId: fixture.semesterId,
      catalogVersionId: fixture.catalogVersionId,
      createdBy: 'actor-1',
    });

    const approvedAt = new Date('2026-08-15T10:00:00.000Z');
    const approved = await repository.approve({
      id: plan.id,
      approvedBy: 'president-1',
      approvedAt,
    });

    expect(approved).not.toBeNull();
    expect(approved?.status).toBe('APPROVED');
    expect(approved?.approvedBy).toBe('president-1');
    expect(approved?.approvedAt?.toISOString()).toBe(approvedAt.toISOString());
  }, 5_000);

  it('returns zero rows for an already approved plan', async () => {
    const fixture = await createPlanAssessmentExecutionFixture(prisma);
    const { plan } = await repository.createIfAbsent({
      executionId: fixture.executionId,
      semesterId: fixture.semesterId,
      catalogVersionId: fixture.catalogVersionId,
      createdBy: 'actor-1',
    });

    const first = await repository.approve({
      id: plan.id,
      approvedBy: 'president-1',
      approvedAt: new Date('2026-08-15T10:00:00.000Z'),
    });
    const second = await repository.approve({
      id: plan.id,
      approvedBy: 'president-2',
      approvedAt: new Date('2026-08-15T10:05:00.000Z'),
    });

    expect(first?.status).toBe('APPROVED');
    expect(second).toBeNull();
  }, 5_000);
});
