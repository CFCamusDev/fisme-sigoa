import type {
  SurveyResultsData,
  SurveyResultsQuestion,
  SurveyResultsScaleLevel,
} from '../ports/survey-results-data-reader.js';

/** Scale «Evidencia en el desempeño (4)» of the seed (RN-052). */
export const EVIDENCE_LEVELS: readonly SurveyResultsScaleLevel[] = [
  { id: 'lvl-4', label: 'Se evidencia totalmente', value: 4, order: 1 },
  { id: 'lvl-3', label: 'Se evidencia mayormente', value: 3, order: 2 },
  { id: 'lvl-2', label: 'Se evidencia parcialmente', value: 2, order: 3 },
  { id: 'lvl-1', label: 'No se evidencia en su desempeño', value: 1, order: 4 },
];

export function buildQuestion(overrides: Partial<SurveyResultsQuestion>): SurveyResultsQuestion {
  return {
    id: 'q-oep1',
    sectionId: 'sec-1',
    sectionTitle: 'Revisión OE 2026',
    sectionOrder: 2,
    order: 1,
    type: 'OE',
    code: 'OEP1',
    text: 'Enunciado del objetivo',
    levels: EVIDENCE_LEVELS,
    ...overrides,
  };
}

export function buildResultsData(overrides: Partial<SurveyResultsData> = {}): SurveyResultsData {
  return {
    totalRespondents: 8,
    questions: [buildQuestion({})],
    levelCounts: [],
    openAnswers: [],
    ...overrides,
  };
}
