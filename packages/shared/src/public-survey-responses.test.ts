import { describe, expect, it } from 'vitest';
import {
  PUBLIC_RESPONSE_MAX_ANSWERS,
  PUBLIC_TOKEN_MAX_LENGTH,
  PUBLIC_TOKEN_MIN_LENGTH,
  publicSurveySchema,
  publicTokenParamSchema,
  submitInvitationResponseRequestSchema,
  submitResponseResultSchema,
  submitSessionResponseRequestSchema,
} from './public-survey-responses.js';
import { SURVEY_QUESTION_TEXT_MAX_LENGTH } from './surveys.js';

describe('public-survey-responses schemas', () => {
  describe('publicTokenParamSchema', () => {
    it('accepts a valid base64url token', () => {
      const valid = 'aB1_-'.repeat(8) + 'xyz';
      expect(publicTokenParamSchema.parse({ token: valid })).toEqual({ token: valid });
    });

    it('rejects tokens shorter than min, longer than max, non-base64url, or with extra keys', () => {
      expect(() =>
        publicTokenParamSchema.parse({ token: 'a'.repeat(PUBLIC_TOKEN_MIN_LENGTH - 1) }),
      ).toThrow();
      expect(() =>
        publicTokenParamSchema.parse({ token: 'a'.repeat(PUBLIC_TOKEN_MAX_LENGTH + 1) }),
      ).toThrow();
      expect(() => publicTokenParamSchema.parse({ token: 'a'.repeat(20) + '!' })).toThrow();
      expect(() => publicTokenParamSchema.parse({ token: 'a'.repeat(43), extra: true })).toThrow();
    });
  });

  describe('publicSurveySchema', () => {
    it('parses a valid public survey view with nullable scales', () => {
      const input = {
        title: 'Encuesta de validación OE',
        access: {
          via: 'INVITATION' as const,
          requiresRespondentData: false,
          representsInstitution: false,
        },
        sections: [
          {
            id: 'sec-1',
            kind: 'PROCESS' as const,
            title: 'Objetivos Educacionales',
            questions: [
              {
                id: 'q-1',
                type: 'OE' as const,
                text: 'Evalúe el OE1',
                required: true,
                scale: {
                  levels: [
                    { id: 'lvl-1', label: 'Bajo', value: 1 },
                    { id: 'lvl-5', label: 'Alto', value: 5 },
                  ],
                },
              },
              {
                id: 'q-2',
                type: 'OPEN' as const,
                text: 'Comentarios',
                required: false,
                scale: null,
              },
            ],
          },
        ],
      };

      expect(publicSurveySchema.parse(input)).toEqual(input);
    });

    it('rejects unknown fields in publicSurveySchema', () => {
      expect(() =>
        publicSurveySchema.parse({
          title: 'Encuesta',
          access: {
            via: 'SESSION_LINK',
            requiresRespondentData: true,
            representsInstitution: false,
          },
          sections: [],
          internalId: 'secret',
        }),
      ).toThrow();
    });
  });

  describe('submitInvitationResponseRequestSchema', () => {
    it('accepts valid payload and rejects unaccepted declaration or unknown keys', () => {
      const valid = {
        declarationAccepted: true as const,
        answers: [{ questionId: 'q-1', scaleLevelId: 'lvl-1' }],
      };
      expect(submitInvitationResponseRequestSchema.parse(valid)).toEqual(valid);

      expect(() =>
        submitInvitationResponseRequestSchema.parse({
          declarationAccepted: false,
          answers: [],
        }),
      ).toThrow();

      expect(() =>
        submitInvitationResponseRequestSchema.parse({
          declarationAccepted: true,
          answers: [{ questionId: 'q-1', text: 'a'.repeat(SURVEY_QUESTION_TEXT_MAX_LENGTH + 1) }],
        }),
      ).toThrow();

      expect(() =>
        submitInvitationResponseRequestSchema.parse({
          declarationAccepted: true,
          answers: Array.from({ length: PUBLIC_RESPONSE_MAX_ANSWERS + 1 }, (_, i) => ({
            questionId: `q-${i}`,
          })),
        }),
      ).toThrow();

      expect(() =>
        submitInvitationResponseRequestSchema.parse({
          ...valid,
          respondent: { fullName: 'No permitido' },
        }),
      ).toThrow();
    });
  });

  describe('submitSessionResponseRequestSchema', () => {
    it('accepts valid respondent data and rejects invalid dni or extra fields', () => {
      const valid = {
        declarationAccepted: true as const,
        respondent: {
          fullName: 'Lucía Paredes',
          dni: '12345678',
          position: 'Egresada',
        },
        answers: [{ questionId: 'q-1', scaleLevelId: 'lvl-1' }],
      };

      expect(submitSessionResponseRequestSchema.parse(valid)).toEqual(valid);

      expect(() =>
        submitSessionResponseRequestSchema.parse({
          ...valid,
          respondent: { ...valid.respondent, dni: '1234567' },
        }),
      ).toThrow();

      expect(() =>
        submitSessionResponseRequestSchema.parse({
          ...valid,
          respondent: { ...valid.respondent, extra: 'x' },
        }),
      ).toThrow();
    });
  });

  describe('submitResponseResultSchema', () => {
    it('accepts only submitted: true', () => {
      expect(submitResponseResultSchema.parse({ submitted: true })).toEqual({ submitted: true });
      expect(() => submitResponseResultSchema.parse({ submitted: false })).toThrow();
      expect(() => submitResponseResultSchema.parse({ submitted: true, extra: 'x' })).toThrow();
    });
  });
});
