import type { OnboardingMilestoneKey } from '@sigoa/shared';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  OnboardingProgressCountParams,
  OnboardingProgressReader,
} from '../../domain/ports/onboarding-progress-reader.js';

function toDate(dateOnly: string): Date {
  return new Date(`${dateOnly}T00:00:00.000Z`);
}

/**
 * Modelo de lectura de «Primeros pasos» (HU-095, D2-3): un `count` por hito solicitado, en
 * paralelo y sobre los índices existentes. Solo devuelve cantidades: nunca selecciona columnas
 * personales ni valores de parámetros. No importa nada de otros módulos.
 */
export class PrismaOnboardingProgressReader implements OnboardingProgressReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async count(
    params: OnboardingProgressCountParams,
  ): Promise<ReadonlyMap<OnboardingMilestoneKey, number>> {
    const db = this.dbProvider.get();
    const today = toDate(params.today);
    const { actorId, year } = params;

    let currentSemesterId: Promise<string | null> | undefined;
    const semesterId = (): Promise<string | null> => {
      currentSemesterId ??= db.semester
        .findFirst({
          where: { startDate: { lte: today }, endDate: { gte: today } },
          orderBy: { startDate: 'desc' },
          select: { id: true },
        })
        .then((row) => row?.id ?? null);
      return currentSemesterId;
    };

    const inCurrentSemester = async <T>(run: (id: string) => Promise<T>, empty: T): Promise<T> => {
      const id = await semesterId();
      return id === null ? empty : run(id);
    };

    const counters: Readonly<Record<OnboardingMilestoneKey, () => Promise<number | undefined>>> = {
      SEMESTER_CURRENT: () =>
        db.semester.count({ where: { startDate: { lte: today }, endDate: { gte: today } } }),
      PARAMETERS_CURRENT: async () => {
        const id = await semesterId();
        return db.parameter.count({
          where: {
            OR: [
              { effectiveFromSemesterId: null },
              ...(id === null ? [] : [{ effectiveFromSemesterId: id }]),
            ],
          },
        });
      },
      RESPONSE_SCALE: () => db.responseScale.count(),
      TEACHER_ACCOUNTS: () =>
        db.user.count({
          where: {
            status: 'ACTIVE',
            userRoles: {
              some: {
                role: {
                  status: 'ACTIVE',
                  rolePermissions: {
                    some: { scope: 'OWN', permission: { code: 'instrumento.editar' } },
                  },
                },
              },
            },
          },
        }),
      STUDY_PLAN_CURRENT: () => db.studyPlan.count({ where: { status: 'CURRENT' } }),
      OFFERING_WITH_TEACHER: () =>
        inCurrentSemester(
          (id) => db.courseOffering.count({ where: { semesterId: id, teacherId: { not: null } } }),
          0,
        ),
      COMMITTEE_CURRENT: () =>
        db.qualityCommittee.count({
          where: { periodStart: { lte: today }, periodEnd: { gte: today } },
        }),
      CATALOG_CURRENT: () => db.catalogVersion.count({ where: { status: 'APPROVED' } }),
      EXECUTION_THIS_YEAR: () =>
        db.processExecution.count({ where: { year, status: { not: 'VOIDED' } } }),
      INSTRUMENTS_PENDING: () => db.instrument.count({ where: { status: 'PENDING_APPROVAL' } }),
      MEASUREMENTS_PENDING: () => db.courseMeasurement.count({ where: { status: 'SENT' } }),
      IMPROVEMENT_PLAN_THIS_YEAR: () => db.improvementPlan.count({ where: { year } }),
      STAKEHOLDERS: () => db.stakeholder.count({ where: { status: 'ACTIVE' } }),
      STAKEHOLDER_LIST: () => db.stakeholderList.count(),
      SESSION_WITH_SURVEY: () => db.session.count({ where: { surveys: { some: {} } } }),
      MINUTES_IN_REVIEW_OR_SIGNED: () =>
        db.minutes.count({ where: { status: { in: ['IN_REVIEW', 'SIGNED'] } } }),
      UNMET_WITHOUT_ACTION: () =>
        db.attributeResult.count({
          where: { supersededBy: null, meetsTarget: false, improvementActions: { none: {} } },
        }),
      RESULTS_AVAILABLE: () => db.attributeResult.count({ where: { supersededBy: null } }),
      MY_OFFERING: () =>
        inCurrentSemester(
          (id) => db.courseOffering.count({ where: { semesterId: id, teacherId: actorId } }),
          0,
        ),
      MY_INSTRUMENT_SENT: () =>
        db.instrument.count({
          where: {
            status: { in: ['PENDING_APPROVAL', 'APPROVED'] },
            courseOffering: { teacherId: actorId },
          },
        }),
      MY_INSTRUMENT_APPROVED: () =>
        db.instrument.count({
          where: { status: 'APPROVED', courseOffering: { teacherId: actorId } },
        }),
      MY_MEASUREMENT_SENT: () =>
        db.courseMeasurement.count({
          where: {
            status: { in: ['SENT', 'REVIEWED'] },
            courseOffering: { teacherId: actorId },
          },
        }),
      MY_MEASUREMENT_REVIEWED: () =>
        db.courseMeasurement.count({
          where: { status: 'REVIEWED', courseOffering: { teacherId: actorId } },
        }),
      MY_ACTIONS_PENDING: async () => {
        const responsible = { responsibleMember: { userId: actorId } };
        // Aparece solo si el actor es responsable de al menos una acción de cualquier estado.
        const owned = await db.improvementAction.count({ where: responsible });
        if (owned === 0) {
          return undefined;
        }
        return db.improvementAction.count({
          where: { ...responsible, status: { in: ['APPROVED', 'IN_PROGRESS'] } },
        });
      },
    };

    const entries = await Promise.all(
      params.keys.map(async (key) => [key, await counters[key]()] as const),
    );
    const result = new Map<OnboardingMilestoneKey, number>();
    for (const [key, value] of entries) {
      if (value !== undefined) {
        result.set(key, value);
      }
    }
    return result;
  }
}
