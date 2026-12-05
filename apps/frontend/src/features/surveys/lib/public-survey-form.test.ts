import type { PublicSurveyDto } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import {
  buildPublicResponseDefaultValues,
  buildPublicResponseFormSchema,
  toSubmitRequest,
} from './public-survey-form';

function makePublicSurvey(requiresRespondentData: boolean): PublicSurveyDto {
  return {
    title: 'Encuesta OE',
    access: {
      via: requiresRespondentData ? 'SESSION_LINK' : 'INVITATION',
      requiresRespondentData,
      representsInstitution: false,
    },
    sections: [
      {
        id: 'sec-resp',
        kind: 'RESPONDENT',
        title: 'Datos',
        questions: [
          ...(requiresRespondentData
            ? [
                {
                  id: 'q-dni',
                  type: 'RESPONDENT_DNI' as const,
                  text: 'DNI',
                  required: true,
                  scale: null,
                },
              ]
            : []),
          {
            id: 'q-decl',
            type: 'DECLARATION',
            text: 'Declaración',
            required: true,
            scale: null,
          },
        ],
      },
      {
        id: 'sec-proc',
        kind: 'PROCESS',
        title: 'Objetivos',
        questions: [
          {
            id: 'q-oe1',
            type: 'OE',
            text: 'Evalúe OEP1',
            required: true,
            scale: {
              levels: [
                { id: 'lvl-1', label: 'Bajo', value: 1 },
                { id: 'lvl-4', label: 'Alto', value: 4 },
              ],
            },
          },
        ],
      },
      {
        id: 'sec-open',
        kind: 'OPEN',
        title: 'Comentarios',
        questions: [
          {
            id: 'q-open',
            type: 'OPEN',
            text: 'Sugerencias',
            required: false,
            scale: null,
          },
        ],
      },
    ],
  };
}

describe('public-survey-form pure logic (HU-038, T-038-16)', () => {
  it('validates invitation form without respondent fields and builds request without empty optional answers', () => {
    const survey = makePublicSurvey(false);
    const schema = buildPublicResponseFormSchema(survey);
    const defaults = buildPublicResponseDefaultValues(survey);

    expect(defaults.respondent).toBeUndefined();
    expect(schema.safeParse(defaults).success).toBe(false);

    const validValues = {
      ...defaults,
      declarationAccepted: true,
      answers: { 'q-oe1': 'lvl-4', 'q-open': '   ' },
    };

    expect(schema.safeParse(validValues).success).toBe(true);
    expect(toSubmitRequest(survey, validValues)).toEqual({
      declarationAccepted: true,
      answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
    });
  });

  it('requires respondent data when access requiresRespondentData=true', () => {
    const survey = makePublicSurvey(true);
    const schema = buildPublicResponseFormSchema(survey);
    const defaults = buildPublicResponseDefaultValues(survey);

    expect(defaults.respondent).toEqual({ fullName: '', dni: '', position: '' });

    const invalidDni = {
      ...defaults,
      declarationAccepted: true,
      respondent: { fullName: 'Lucía Paredes', dni: '123', position: 'Egresada' },
      answers: { 'q-oe1': 'lvl-1', 'q-open': 'Todo bien' },
    };
    expect(schema.safeParse(invalidDni).success).toBe(false);

    const validValues = {
      ...invalidDni,
      respondent: { fullName: 'Lucía Paredes', dni: '12345678', position: 'Egresada' },
    };
    expect(schema.safeParse(validValues).success).toBe(true);
    expect(toSubmitRequest(survey, validValues)).toEqual({
      declarationAccepted: true,
      respondent: { fullName: 'Lucía Paredes', dni: '12345678', position: 'Egresada' },
      answers: [
        { questionId: 'q-oe1', scaleLevelId: 'lvl-1' },
        { questionId: 'q-open', text: 'Todo bien' },
      ],
    });
  });
});
