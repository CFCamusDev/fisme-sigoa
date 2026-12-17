import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { ImprovementActionProps } from '../../domain/entities/improvement-action.js';
import type {
  ImprovementActionLabelReader,
  ImprovementActionResolvedLabels,
} from '../../domain/ports/improvement-action-label-reader.js';

export class PrismaImprovementActionLabelReader implements ImprovementActionLabelReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async resolve(action: ImprovementActionProps): Promise<ImprovementActionResolvedLabels> {
    const db = this.dbProvider.get();

    const [member, objectives, attributes, attributeResult, minutes] = await Promise.all([
      db.committeeMember.findUnique({
        where: { id: action.responsibleMemberId },
        select: { id: true, fullName: true, degree: true },
      }),
      db.educationalObjective.findMany({
        where: { id: { in: [...action.objectiveIds] } },
        orderBy: { order: 'asc' },
        select: { id: true, code: true, statement: true },
      }),
      db.graduateAttribute.findMany({
        where: { id: { in: [...action.attributeIds] } },
        orderBy: { order: 'asc' },
        select: { id: true, code: true, name: true },
      }),
      action.source.type === 'ATTRIBUTE_RESULT'
        ? db.attributeResult.findUnique({
            where: { id: action.source.attributeResultId },
            select: {
              combinedAchievement: true,
              target: true,
              attribute: { select: { code: true, name: true } },
              semester: { select: { code: true } },
            },
          })
        : Promise.resolve(null),
      action.source.type === 'MINUTES'
        ? db.minutes.findUnique({
            where: { id: action.source.minutesId },
            select: { id: true, sessionId: true, number: true, status: true },
          })
        : Promise.resolve(null),
    ]);

    const replacement =
      minutes && minutes.status === 'VOIDED'
        ? await db.minutes.findFirst({
            where: { correctedMinutesId: minutes.id, status: { not: 'VOIDED' } },
            orderBy: { createdAt: 'desc' },
            select: { number: true },
          })
        : null;

    return {
      responsible: member ?? {
        id: action.responsibleMemberId,
        fullName: action.responsibleMemberId,
        degree: '',
      },
      objectives,
      attributes,
      source: {
        type: action.source.type,
        attributeResult: attributeResult
          ? {
              attributeCode: attributeResult.attribute.code,
              attributeName: attributeResult.attribute.name,
              semesterCode: attributeResult.semester.code,
              combinedAchievement: Number(attributeResult.combinedAchievement),
              target: attributeResult.target,
            }
          : null,
        minutes: minutes
          ? {
              id: minutes.id,
              sessionId: minutes.sessionId,
              number: minutes.number,
              status: minutes.status,
              replacedByNumber: replacement?.number ?? null,
            }
          : null,
      },
    };
  }
}
