import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  ImprovementAnnexAction,
  ImprovementAnnexEvidence,
  ImprovementAnnexReader,
  ImprovementAnnexSource,
} from '../../domain/ports/improvement-annex-reader.js';

/**
 * Lee el plan con sus acciones y los OE de la versión vigente (aprobada) del catálogo del programa
 * (HU-068, RN-041). Solo lectura; el responsable se expone por su nombre completo.
 */
export class PrismaImprovementAnnexReader implements ImprovementAnnexReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async read(planId: string): Promise<ImprovementAnnexSource | null> {
    const db = this.dbProvider.get();
    const plan = await db.improvementPlan.findUnique({
      where: { id: planId },
      select: {
        id: true,
        year: true,
        programId: true,
        actions: {
          orderBy: { sequence: 'asc' },
          select: {
            code: true,
            name: true,
            description: true,
            deadline: true,
            resources: true,
            goals: true,
            status: true,
            attributes: { select: { attribute: { select: { code: true, order: true } } } },
            objectives: { select: { objective: { select: { code: true } } } },
            responsibleMember: { select: { fullName: true } },
            report: {
              select: {
                evidences: { orderBy: { id: 'asc' }, select: { url: true, description: true } },
              },
            },
            followUps: {
              orderBy: { createdAt: 'asc' },
              select: {
                evidences: { orderBy: { id: 'asc' }, select: { url: true, description: true } },
              },
            },
            impactEvaluation: { select: { assessment: true } },
          },
        },
      },
    });
    if (!plan) {
      return null;
    }

    const version = await db.catalogVersion.findFirst({
      where: { programId: plan.programId, status: 'APPROVED' },
      select: {
        number: true,
        objectives: { orderBy: { order: 'asc' }, select: { code: true, order: true } },
      },
    });

    const actions: ImprovementAnnexAction[] = plan.actions.map((row) => {
      const evidences: ImprovementAnnexEvidence[] = [
        ...(row.report?.evidences ?? []),
        ...row.followUps.flatMap((followUp) => followUp.evidences),
      ].map((evidence) => ({ description: evidence.description, url: evidence.url }));

      return {
        code: row.code,
        name: row.name,
        description: row.description,
        attributeCodes: [...row.attributes]
          .sort((left, right) => left.attribute.order - right.attribute.order)
          .map((item) => item.attribute.code),
        objectiveCodes: row.objectives.map((item) => item.objective.code),
        deadline: row.deadline,
        resources: row.resources,
        goals: row.goals,
        responsibleName: row.responsibleMember.fullName,
        status: row.status,
        evidences,
        impact: row.impactEvaluation?.assessment ?? null,
      };
    });

    return {
      plan: { id: plan.id, year: plan.year },
      actions,
      currentObjectives: version?.objectives ?? [],
      catalogVersionNumber: version?.number ?? null,
    };
  }
}
