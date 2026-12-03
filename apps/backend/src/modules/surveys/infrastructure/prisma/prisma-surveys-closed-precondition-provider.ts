import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';

const SURVEYS_CLOSED_LABEL = 'Todas las encuestas de las sesiones están cerradas';

export interface SurveysClosedPreconditionExecutionRef {
  readonly id: string;
}

export interface SurveysClosedPreconditionResult {
  readonly code: 'SESSIONS_SURVEYS_CLOSED';
  readonly label: string;
  readonly state: 'MET' | 'UNMET' | 'NOT_VERIFIABLE';
}

/**
 * Precondition provider of HU-029 «encuestas cerradas» (RF-029, RF-035). It structurally satisfies
 * the `ExecutionPreconditionProvider` port of `processes` and is composed in `routes.ts`, so
 * `processes` never imports the interior of `surveys`.
 *
 * Met when the sessions of the execution have at least one survey and every one is CLOSED (D6).
 * Meant to run inside the advance transaction (execution row locked).
 */
export class PrismaSurveysClosedPreconditionProvider {
  readonly codes = ['SESSIONS_SURVEYS_CLOSED'] as const;

  constructor(private readonly dbProvider: DbProvider) {}

  async evaluate(
    execution: SurveysClosedPreconditionExecutionRef,
  ): Promise<readonly SurveysClosedPreconditionResult[]> {
    const db = this.dbProvider.get();
    const where = { session: { executions: { some: { processExecutionId: execution.id } } } };

    const [total, notClosed] = await Promise.all([
      db.survey.count({ where }),
      db.survey.count({ where: { ...where, status: { not: 'CLOSED' } } }),
    ]);

    return [
      {
        code: 'SESSIONS_SURVEYS_CLOSED',
        label: SURVEYS_CLOSED_LABEL,
        state: total >= 1 && notClosed === 0 ? 'MET' : 'UNMET',
      },
    ];
  }
}
