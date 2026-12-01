import type { SurveyQuestionType } from '../entities/survey-question.js';

export interface StandardQuestionDefinition {
  readonly type: SurveyQuestionType;
  readonly text: string;
  readonly required: boolean;
}

export const RESPONDENT_QUESTIONS: readonly StandardQuestionDefinition[] = [
  {
    type: 'RESPONDENT_NAME',
    text: 'Nombres y apellidos',
    required: true,
  },
  {
    type: 'RESPONDENT_DNI',
    text: 'Documento Nacional de Identidad (DNI)',
    required: true,
  },
  {
    type: 'RESPONDENT_POSITION',
    text: 'Cargo o institución',
    required: true,
  },
  {
    type: 'DECLARATION',
    text: 'Declaración de participación voluntaria',
    required: true,
  },
];

export const OPEN_QUESTIONS: readonly StandardQuestionDefinition[] = [
  {
    type: 'OPEN',
    text: '¿Qué características debería tener el profesional egresado del programa de estudios de Ingeniería de Sistemas de la UNTRM para desempeñarse con éxito?',
    required: false,
  },
  {
    type: 'OPEN',
    text: '¿Cuáles son las tendencias que el programa de estudios debe considerar para formar al futuro profesional del programa?',
    required: false,
  },
  {
    type: 'OPEN',
    text: 'De acuerdo a su conocimiento del programa de estudios, ¿qué aspectos de mejora considera que se deben implementar?',
    required: false,
  },
];
