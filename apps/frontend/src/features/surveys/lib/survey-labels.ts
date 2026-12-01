import type {
  ProcessTypeValue,
  SurveyQuestionTypeValue,
  SurveySectionKindValue,
} from '@sigoa/shared';

export const SURVEY_SECTION_KIND_LABELS: Readonly<Record<SurveySectionKindValue, string>> = {
  RESPONDENT: 'Datos del encuestado y declaración',
  PROCESS: 'Proceso evaluado',
  OPEN: 'Preguntas abiertas',
};

export const SURVEY_QUESTION_TYPE_LABELS: Readonly<Record<SurveyQuestionTypeValue, string>> = {
  RESPONDENT_NAME: 'Nombres y apellidos',
  RESPONDENT_DNI: 'DNI',
  RESPONDENT_POSITION: 'Cargo / institución',
  DECLARATION: 'Declaración',
  OE: 'Objetivo Educacional',
  AG: 'Atributo del Graduado',
  OPEN: 'Pregunta abierta',
};

export const SURVEY_PROCESS_TYPE_LABELS: Readonly<Record<ProcessTypeValue, string>> = {
  P611: 'Validación de OE',
  P612: 'Medición de OE',
  P613: 'Revisión de OE',
  P621: 'Establecimiento de AG',
  P622: 'Medición directa de AG',
  P623: 'Medición indirecta de AG',
};
