import { describe, expect, it } from 'vitest';
import { OPEN_QUESTIONS, RESPONDENT_QUESTIONS } from './standard-questions.js';
import { generateSurveyStructure } from './survey-generator.js';

describe('standard survey questions (T-034-24, CA3)', () => {
  it('includes respondent name, DNI, position and the participation declaration as required', () => {
    expect(RESPONDENT_QUESTIONS.map((question) => question.type)).toEqual([
      'RESPONDENT_NAME',
      'RESPONDENT_DNI',
      'RESPONDENT_POSITION',
      'DECLARATION',
    ]);
    expect(RESPONDENT_QUESTIONS.every((question) => question.required === true)).toBe(true);
  });

  it('includes the three standard open questions as optional', () => {
    expect(OPEN_QUESTIONS).toHaveLength(3);
    expect(OPEN_QUESTIONS.every((question) => question.type === 'OPEN')).toBe(true);
    expect(OPEN_QUESTIONS.every((question) => question.required === false)).toBe(true);
    expect(OPEN_QUESTIONS.map((question) => question.text)).toEqual([
      '¿Qué características debería tener el profesional egresado del programa de estudios de Ingeniería de Sistemas de la UNTRM para desempeñarse con éxito?',
      '¿Cuáles son las tendencias que el programa de estudios debe considerar para formar al futuro profesional del programa?',
      'De acuerdo a su conocimiento del programa de estudios, ¿qué aspectos de mejora considera que se deben implementar?',
    ]);
  });

  it('has no scale in any standard question', () => {
    const generated = generateSurveyStructure({
      executions: [
        {
          id: 'exec-1',
          name: 'Medición AG',
          type: 'P623',
          catalogVersionId: 'cat-1',
          templateVersionId: 'tpl-1',
          defaultScaleId: 'scale-1',
          items: [{ id: 'ag-1', code: 'AG-C01', statement: 'Atributo 1' }],
        },
      ],
    });

    const respondentSection = generated.sections.find((section) => section.kind === 'RESPONDENT');
    const openSection = generated.sections.find((section) => section.kind === 'OPEN');

    expect(respondentSection?.questions).toHaveLength(4);
    expect(openSection?.questions).toHaveLength(3);
    expect(respondentSection?.questions.every((question) => question.scaleId === null)).toBe(true);
    expect(openSection?.questions.every((question) => question.scaleId === null)).toBe(true);
  });
});
