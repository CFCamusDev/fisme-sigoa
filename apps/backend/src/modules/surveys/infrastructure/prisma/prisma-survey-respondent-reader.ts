import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  SurveyRespondentMatch,
  SurveyRespondentReader,
} from '../../domain/ports/survey-respondent-reader.js';

export class PrismaSurveyRespondentReader implements SurveyRespondentReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findByDni(surveyId: string, dni: string): Promise<SurveyRespondentMatch | null> {
    const member = await this.dbProvider.get().stakeholderListMember.findFirst({
      where: {
        list: {
          sessions: {
            some: {
              surveys: {
                some: {
                  id: surveyId,
                },
              },
            },
          },
        },
        OR: [
          {
            stakeholder: {
              dni,
              status: 'ACTIVE',
            },
          },
          {
            representativeDni: dni,
            stakeholder: {
              status: 'ACTIVE',
            },
          },
        ],
      },
      orderBy: [{ id: 'asc' }],
      select: {
        id: true,
        fullName: true,
        position: true,
        stakeholder: {
          select: {
            position: true,
          },
        },
      },
    });

    if (!member) {
      return null;
    }

    return {
      listMemberId: member.id,
      fullName: member.fullName,
      position: member.position ?? member.stakeholder.position ?? null,
    };
  }
}
