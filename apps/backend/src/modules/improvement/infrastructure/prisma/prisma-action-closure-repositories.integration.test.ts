import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createImprovementActionFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { ActionImpactEvaluation } from '../../domain/entities/action-impact-evaluation.js';
import { ActionReport } from '../../domain/entities/action-report.js';
import { ImprovementAction } from '../../domain/entities/improvement-action.js';
import { PrismaActionImpactEvaluationRepository } from './prisma-action-impact-evaluation-repository.js';
import { PrismaActionReportRepository } from './prisma-action-report-repository.js';
import { PrismaImprovementActionRepository } from './prisma-improvement-action-repository.js';

const ROUNDS = 3;
const CONCURRENCY = 8;
const AT = new Date('2027-06-20T16:00:00.000Z');

describe('Action report and impact evaluation repositories (PostgreSQL real, T-067-15)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const reportRepository = new PrismaActionReportRepository(unitOfWork);
  const evaluationRepository = new PrismaActionImpactEvaluationRepository(unitOfWork);
  const actionRepository = new PrismaImprovementActionRepository(unitOfWork);

  function buildReport(actionId: string) {
    return ActionReport.register({
      id: randomUUID(),
      actionId,
      summary: 'Se actualizó el sílabo',
      results: 'Cobertura del 100 %',
      evidences: [
        { url: 'https://example.com/a', description: 'Primera evidencia' },
        { url: 'https://example.com/b', description: 'Segunda evidencia' },
      ],
      createdBy: 'user-1',
      now: AT,
    });
  }

  function buildEvaluation(actionId: string) {
    return ActionImpactEvaluation.register({
      id: randomUUID(),
      actionId,
      assessment: 'El indicador mejoró',
      createdBy: 'user-2',
      now: AT,
    });
  }

  it('persists a report with its evidences and reads it back', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      {
        status: 'IN_PROGRESS',
      },
    );
    const report = buildReport(actionId);

    await unitOfWork.run(() => reportRepository.create(report));

    const stored = await reportRepository.findByAction(actionId);
    expect(stored).toMatchObject({
      id: report.id,
      actionId,
      summary: 'Se actualizó el sílabo',
      results: 'Cobertura del 100 %',
      createdBy: 'user-1',
    });
    expect(stored?.evidences.map((item) => item.description).sort()).toEqual([
      'Primera evidencia',
      'Segunda evidencia',
    ]);
  }, 5_000);

  it('returns null for an action without report or evaluation', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(prisma, scenario, 1);

    expect(await reportRepository.findByAction(actionId)).toBeNull();
    expect(await evaluationRepository.findByAction(actionId)).toBeNull();
  }, 5_000);

  it('persists an evaluation and reads it back', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      {
        status: 'IMPLEMENTED',
      },
    );
    const evaluation = buildEvaluation(actionId);

    await unitOfWork.run(() => evaluationRepository.create(evaluation));

    expect(await evaluationRepository.findByAction(actionId)).toMatchObject({
      id: evaluation.id,
      actionId,
      assessment: 'El indicador mejoró',
      createdBy: 'user-2',
    });
  }, 5_000);

  it('allows a single report and a single evaluation per action', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      {
        status: 'IMPLEMENTED',
      },
    );
    await unitOfWork.run(async () => {
      await reportRepository.create(buildReport(actionId));
      await evaluationRepository.create(buildEvaluation(actionId));
    });

    await expect(
      unitOfWork.run(() => reportRepository.create(buildReport(actionId))),
    ).rejects.toThrow();
    await expect(
      unitOfWork.run(() => evaluationRepository.create(buildEvaluation(actionId))),
    ).rejects.toThrow();
    expect(await prisma.actionReport.count({ where: { actionId } })).toBe(1);
    expect(await prisma.actionImpactEvaluation.count({ where: { actionId } })).toBe(1);
  }, 5_000);

  it('rolls back the report and its evidences when the transaction fails', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      {
        status: 'IN_PROGRESS',
      },
    );

    await expect(
      unitOfWork.run(async () => {
        await reportRepository.create(buildReport(actionId));
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');

    expect(await reportRepository.findByAction(actionId)).toBeNull();
    expect(await prisma.actionReportEvidence.count()).toBe(0);
  }, 5_000);

  it('marks an action as implemented only from in progress and only once', async () => {
    const scenario = await createImprovementScenario(prisma);
    const inProgressId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      {
        status: 'IN_PROGRESS',
      },
    );
    const approvedId = await createImprovementActionFixture(
      prisma,
      scenario,
      2,
      {},
      {
        status: 'APPROVED',
      },
    );

    const outcome = await unitOfWork.run(async () => {
      const inProgress = await actionRepository.findByIdForUpdate(inProgressId);
      const approved = await actionRepository.findByIdForUpdate(approvedId);
      if (!inProgress || !approved) throw new Error('Acción no encontrada');
      const implemented = inProgress.markImplemented({ now: AT });
      return {
        first: await actionRepository.markImplemented(implemented),
        second: await actionRepository.markImplemented(implemented),
        // La fila sigue Aprobada: la actualización condicional no aplica.
        approved: await actionRepository.markImplemented(
          ImprovementAction.restore({
            ...approved.toProps(),
            status: 'IN_PROGRESS',
          }).markImplemented({ now: AT }),
        ),
      };
    });

    expect(outcome).toEqual({ first: true, second: false, approved: false });
    const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: inProgressId } });
    expect(row.status).toBe('IMPLEMENTED');
    expect(row.startedAt).not.toBeNull();
  }, 5_000);

  it('marks an action as evaluated only from implemented and only once', async () => {
    const scenario = await createImprovementScenario(prisma);
    const implementedId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      {
        status: 'IMPLEMENTED',
      },
    );

    const outcome = await unitOfWork.run(async () => {
      const action = await actionRepository.findByIdForUpdate(implementedId);
      if (!action) throw new Error('Acción no encontrada');
      const evaluated = action.markEvaluated({ now: AT });
      return {
        first: await actionRepository.markEvaluated(evaluated),
        second: await actionRepository.markEvaluated(evaluated),
      };
    });

    expect(outcome).toEqual({ first: true, second: false });
    const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: implementedId } });
    expect(row.status).toBe('EVALUATED');
  }, 5_000);

  it('lets only one of N concurrent implementations win', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const scenario = await createImprovementScenario(prisma);
      const actionId = await createImprovementActionFixture(
        prisma,
        scenario,
        1,
        {},
        {
          status: 'IN_PROGRESS',
        },
      );

      const results = await Promise.all(
        Array.from({ length: CONCURRENCY }, () =>
          unitOfWork.run(async () => {
            const action = await actionRepository.findByIdForUpdate(actionId);
            if (!action) throw new Error('Acción no encontrada');
            if (action.status !== 'IN_PROGRESS') return false;
            return actionRepository.markImplemented(action.markImplemented({ now: AT }));
          }),
        ),
      );

      expect(results.filter(Boolean)).toHaveLength(1);
    }
  }, 15_000);
});
