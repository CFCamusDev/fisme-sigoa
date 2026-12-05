import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  PublicSurveyContent,
  PublicSurveyReader,
} from '../../domain/ports/public-survey-reader.js';

export class PrismaPublicSurveyReader implements PublicSurveyReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async load(surveyId: string): Promise<PublicSurveyContent | null> {
    const survey = await this.dbProvider.get().survey.findUnique({
      where: { id: surveyId },
      select: {
        title: true,
        session: {
          select: {
            stakeholderType: true,
          },
        },
        sections: {
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            kind: true,
            title: true,
            questions: {
              orderBy: [{ order: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                type: true,
                text: true,
                required: true,
                scale: {
                  select: {
                    levels: {
                      orderBy: [{ order: 'asc' }, { id: 'asc' }],
                      select: {
                        id: true,
                        label: true,
                        value: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!survey) {
      return null;
    }

    return {
      title: survey.title,
      audience: survey.session.stakeholderType,
      sections: survey.sections.map((section) => ({
        id: section.id,
        kind: section.kind,
        title: section.title,
        questions: section.questions.map((question) => ({
          id: question.id,
          type: question.type,
          text: question.text,
          required: question.required,
          scale: question.scale
            ? {
                levels: question.scale.levels.map((level) => ({
                  id: level.id,
                  label: level.label,
                  value: level.value,
                })),
              }
            : null,
        })),
      })),
    };
  }
}
