import type {
  ListSessionSurveysResponse,
  ResponseScaleDto,
  SurveyDto,
  SurveyQuestionDto,
  SurveyResultsResponse,
} from '@sigoa/shared';

export const SAMPLE_RESPONSE_SCALES: ResponseScaleDto[] = [
  {
    id: 'scale-num',
    code: 'NUMERIC_1_5',
    name: 'Numérica 1-5',
    type: 'NUMERIC',
    inUse: false,
    levels: [
      { order: 1, label: 'Totalmente en desacuerdo', value: 1, countsAsAchievement: false },
      { order: 2, label: 'En desacuerdo', value: 2, countsAsAchievement: false },
      { order: 3, label: 'Neutral', value: 3, countsAsAchievement: false },
      { order: 4, label: 'De acuerdo', value: 4, countsAsAchievement: true },
      { order: 5, label: 'Totalmente de acuerdo', value: 5, countsAsAchievement: true },
    ],
  },
  {
    id: 'scale-ev',
    code: 'EVIDENCE_4',
    name: 'Evidencia 4 niveles',
    type: 'EVIDENCE',
    inUse: false,
    levels: [
      { order: 1, label: 'No se evidencia', value: 1, countsAsAchievement: false },
      { order: 2, label: 'Poco evidente', value: 2, countsAsAchievement: false },
      { order: 3, label: 'Evidente', value: 3, countsAsAchievement: true },
      { order: 4, label: 'Muy evidente', value: 4, countsAsAchievement: true },
    ],
  },
];

export const SAMPLE_RESPONDENT_QUESTIONS: SurveyQuestionDto[] = [
  {
    id: 'q-name',
    type: 'RESPONDENT_NAME',
    order: 1,
    text: 'Nombres y apellidos',
    officialStatement: null,
    catalogItemCode: null,
    scaleId: null,
    scaleName: null,
    required: true,
  },
  {
    id: 'q-dni',
    type: 'RESPONDENT_DNI',
    order: 2,
    text: 'Documento Nacional de Identidad (DNI)',
    officialStatement: null,
    catalogItemCode: null,
    scaleId: null,
    scaleName: null,
    required: true,
  },
  {
    id: 'q-pos',
    type: 'RESPONDENT_POSITION',
    order: 3,
    text: 'Cargo o institución',
    officialStatement: null,
    catalogItemCode: null,
    scaleId: null,
    scaleName: null,
    required: true,
  },
  {
    id: 'q-decl',
    type: 'DECLARATION',
    order: 4,
    text: 'Declaración de participación voluntaria',
    officialStatement: null,
    catalogItemCode: null,
    scaleId: null,
    scaleName: null,
    required: true,
  },
];

export const SAMPLE_OE_QUESTION: SurveyQuestionDto = {
  id: 'q-oe-1',
  type: 'OE',
  order: 1,
  text: '¿Considera vigente el OEP1?',
  officialStatement: 'Formar profesionales competentes en ingeniería de sistemas.',
  catalogItemCode: 'OEP1',
  scaleId: 'scale-num',
  scaleName: 'Numérica 1-5',
  required: true,
};

export const SAMPLE_AG_QUESTION: SurveyQuestionDto = {
  id: 'q-ag-1',
  type: 'AG',
  order: 1,
  text: '¿En qué medida el graduado aplica conocimientos de ingeniería?',
  officialStatement: 'Aplica conocimientos de matemáticas, ciencias e ingeniería.',
  catalogItemCode: 'AG-C01',
  scaleId: 'scale-ev',
  scaleName: 'Evidencia 4 niveles',
  required: true,
};

export const SAMPLE_AG_WITHOUT_SCALE: SurveyQuestionDto = {
  ...SAMPLE_AG_QUESTION,
  id: 'q-ag-no-scale',
  order: 2,
  scaleId: null,
  scaleName: null,
};

export const SAMPLE_OPEN_QUESTIONS: SurveyQuestionDto[] = [
  {
    id: 'q-open-1',
    type: 'OPEN',
    order: 1,
    text: '¿Qué características debería tener el profesional egresado del programa de estudios de Ingeniería de Sistemas de la UNTRM para desempeñarse con éxito?',
    officialStatement: null,
    catalogItemCode: null,
    scaleId: null,
    scaleName: null,
    required: false,
  },
  {
    id: 'q-open-2',
    type: 'OPEN',
    order: 2,
    text: '¿Cuáles son las tendencias que el programa de estudios debe considerar para formar al futuro profesional del programa?',
    officialStatement: null,
    catalogItemCode: null,
    scaleId: null,
    scaleName: null,
    required: false,
  },
  {
    id: 'q-open-3',
    type: 'OPEN',
    order: 3,
    text: 'De acuerdo a su conocimiento del programa de estudios, ¿qué aspectos de mejora considera que se deben implementar?',
    officialStatement: null,
    catalogItemCode: null,
    scaleId: null,
    scaleName: null,
    required: false,
  },
];

export const SAMPLE_SURVEY_DTO: SurveyDto = {
  id: 'survey-1',
  sessionId: 'sess-1',
  title: 'Encuesta empleadores 2026',
  status: 'DRAFT',
  minParticipation: 3,
  publishedAt: null,
  closedAt: null,
  closeReason: null,
  sessionLinkActive: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  sections: [
    {
      id: 'sec-resp',
      kind: 'RESPONDENT',
      title: 'Datos del encuestado y declaración',
      order: 1,
      processExecutionId: null,
      processType: null,
      templateVersionId: null,
      catalogVersionId: null,
      questions: SAMPLE_RESPONDENT_QUESTIONS,
    },
    {
      id: 'sec-oe',
      kind: 'PROCESS',
      title: 'Revisión OE 2026',
      order: 2,
      processExecutionId: 'exec-oe',
      processType: 'P613',
      templateVersionId: 'tpl-ver-a5',
      catalogVersionId: 'cat-ver-1',
      questions: [SAMPLE_OE_QUESTION],
    },
    {
      id: 'sec-ag',
      kind: 'PROCESS',
      title: 'Medición indirecta AG 2026',
      order: 3,
      processExecutionId: 'exec-ag',
      processType: 'P623',
      templateVersionId: 'tpl-ver-a10',
      catalogVersionId: 'cat-ver-1',
      questions: [SAMPLE_AG_QUESTION, SAMPLE_AG_WITHOUT_SCALE],
    },
    {
      id: 'sec-open',
      kind: 'OPEN',
      title: 'Preguntas abiertas de mejora continua',
      order: 4,
      processExecutionId: null,
      processType: null,
      templateVersionId: null,
      catalogVersionId: null,
      questions: SAMPLE_OPEN_QUESTIONS,
    },
  ],
};

export function makeSessionSurveysResponse(
  items: SurveyDto[] = [SAMPLE_SURVEY_DTO],
): ListSessionSurveysResponse {
  return { items };
}

/** Results of a survey with 8 respondents: 4 chose «Se evidencia totalmente» for OEP1 (50 %). */
export function surveyResultsFixture(
  overrides: Partial<SurveyResultsResponse> = {},
): SurveyResultsResponse {
  return {
    surveyId: 'survey-1',
    surveyStatus: 'CLOSED',
    isFinal: true,
    calculatedAt: '2026-12-02T15:00:00.000Z',
    totalRespondents: 8,
    minRequired: 3,
    minimumReached: true,
    parametersSnapshot: { minParticipation: 3, answered: 8 },
    items: [
      {
        questionId: 'q-oep1',
        sectionId: 'sec-1',
        sectionTitle: 'Revisión OE 2026',
        kind: 'OE',
        code: 'OEP1',
        statement: 'Los graduados lideran proyectos de software',
        answered: 8,
        unanswered: 0,
        hasResponses: true,
        levels: [
          {
            scaleLevelId: 'l4',
            label: 'Se evidencia totalmente',
            value: 4,
            count: 4,
            percentage: 50,
          },
          {
            scaleLevelId: 'l3',
            label: 'Se evidencia mayormente',
            value: 3,
            count: 3,
            percentage: 37.5,
          },
          {
            scaleLevelId: 'l2',
            label: 'Se evidencia parcialmente',
            value: 2,
            count: 1,
            percentage: 12.5,
          },
          {
            scaleLevelId: 'l1',
            label: 'No se evidencia en su desempeño',
            value: 1,
            count: 0,
            percentage: 0,
          },
        ],
      },
      {
        questionId: 'q-ag1',
        sectionId: 'sec-1',
        sectionTitle: 'Revisión OE 2026',
        kind: 'AG',
        code: 'AG-C01',
        statement: 'Aplica conocimientos de ingeniería',
        answered: 0,
        unanswered: 8,
        hasResponses: false,
        levels: [
          {
            scaleLevelId: 'l4',
            label: 'Se evidencia totalmente',
            value: 4,
            count: 0,
            percentage: 0,
          },
        ],
      },
    ],
    openAnswers: [
      {
        questionId: 'q-open',
        sectionTitle: 'Comentarios',
        questionText: 'Comentarios adicionales',
        answers: ['Fortalecer las prácticas', 'Más convenios con empresas'],
      },
    ],
    ...overrides,
  };
}
