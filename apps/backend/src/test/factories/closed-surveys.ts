import type { SurveyResultPayload } from '@sigoa/shared';
import type { PrismaClient } from '../../shared/prisma/generated/client.js';

let surveySequence = 0;

export interface ClosedSurveyRowOptions {
  readonly sessionId: string;
  readonly title?: string;
  readonly status?: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
  /** `false` deja la encuesta sin `SurveyResult` (por defecto se guarda uno). */
  readonly withResult?: boolean;
  readonly payload?: SurveyResultPayload;
  readonly totalRespondents?: number;
}

/** Resultado ficticio: un OE con dos niveles y una pregunta abierta con dos respuestas. */
export function buildResultPayload(): SurveyResultPayload {
  return {
    items: [
      {
        questionId: 'q-fixture',
        sectionId: 's-fixture',
        sectionTitle: 'Objetivos educacionales',
        kind: 'OE',
        code: 'OEP1',
        statement: 'Enunciado de prueba',
        answered: 4,
        unanswered: 0,
        hasResponses: true,
        levels: [
          { scaleLevelId: 'l-1', label: 'Alto', value: 2, count: 3, percentage: 75 },
          { scaleLevelId: 'l-2', label: 'Bajo', value: 1, count: 1, percentage: 25 },
        ],
      },
    ],
    openAnswers: [
      {
        questionId: 'oq-fixture',
        sectionTitle: 'Preguntas abiertas',
        questionText: '¿Qué mejorarías?',
        answers: ['Más prácticas', 'Más proyectos'],
      },
    ],
  };
}

/** Crea una encuesta de la sesión (cerrada por defecto) con su resultado definitivo guardado. */
export async function createClosedSurveyRow(
  prisma: PrismaClient,
  options: ClosedSurveyRowOptions,
): Promise<string> {
  surveySequence += 1;
  const status = options.status ?? 'CLOSED';
  const survey = await prisma.survey.create({
    data: {
      sessionId: options.sessionId,
      title: options.title ?? `Encuesta de prueba ${surveySequence}`,
      status,
      minParticipation: 1,
      closedAt: status === 'CLOSED' ? new Date('2026-12-09T00:00:00.000Z') : null,
      createdBy: 'seed',
    },
  });
  if ((options.withResult ?? true) && status === 'CLOSED') {
    await prisma.surveyResult.create({
      data: {
        surveyId: survey.id,
        totalRespondents: options.totalRespondents ?? 4,
        payload: (options.payload ?? buildResultPayload()) as unknown as object,
        parametersSnapshot: { minParticipation: 1, answered: options.totalRespondents ?? 4 },
        calculatedBy: 'seed',
        calculatedAt: new Date('2026-12-09T00:00:00.000Z'),
      },
    });
  }
  return survey.id;
}
