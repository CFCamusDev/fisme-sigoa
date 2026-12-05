import { describe, expect, it } from 'vitest';
import {
  SURVEY_CLOSE_REASON_MAX_LENGTH,
  SURVEY_CLOSE_REASON_MIN_LENGTH,
  SURVEY_MAX_EXECUTIONS,
  SURVEY_MAX_SECTIONS,
  SURVEY_QUESTION_TEXT_MAX_LENGTH,
  SURVEY_TITLE_MAX_LENGTH,
  closeSurveyRequestSchema,
  createSurveyRequestSchema,
  publishSurveyRequestSchema,
  sessionLinkResponseSchema,
  setSessionLinkRequestSchema,
  reorderSurveyRequestSchema,
  surveyDtoSchema,
  surveyIdParamSchema,
  surveyQuestionIdParamSchema,
  updateSurveyQuestionRequestSchema,
} from './surveys.js';

describe('surveys schemas', () => {
  it('accepts a title and an optional subset of executions', () => {
    const withoutExecutions = createSurveyRequestSchema.safeParse({
      title: '  Encuesta anual 2026  ',
    });
    expect(withoutExecutions.success).toBe(true);
    if (withoutExecutions.success) {
      expect(withoutExecutions.data.title).toBe('Encuesta anual 2026');
      expect(withoutExecutions.data.executionIds).toBeUndefined();
    }

    const withExecutions = createSurveyRequestSchema.safeParse({
      title: 'Encuesta parcial',
      executionIds: ['exec-1', 'exec-2'],
    });
    expect(withExecutions.success).toBe(true);
  });

  it('rejects a title of 151 characters and an empty title', () => {
    const tooLong = createSurveyRequestSchema.safeParse({
      title: 'a'.repeat(SURVEY_TITLE_MAX_LENGTH + 1),
    });
    expect(tooLong.success).toBe(false);

    const empty = createSurveyRequestSchema.safeParse({
      title: '   ',
    });
    expect(empty.success).toBe(false);
  });

  it('rejects unknown fields', () => {
    const createExtra = createSurveyRequestSchema.safeParse({
      title: 'Encuesta válida',
      extra: 'no-permitido',
    });
    expect(createExtra.success).toBe(false);

    const updateExtra = updateSurveyQuestionRequestSchema.safeParse({
      text: 'Texto válido',
      extra: true,
    });
    expect(updateExtra.success).toBe(false);

    const reorderExtra = reorderSurveyRequestSchema.safeParse({
      sections: [{ id: 'sec-1', questionIds: ['q-1'] }],
      extra: 1,
    });
    expect(reorderExtra.success).toBe(false);
  });

  it('rejects repeated or more than ten executionIds', () => {
    const repeated = createSurveyRequestSchema.safeParse({
      title: 'Encuesta con repetidos',
      executionIds: ['exec-1', 'exec-1'],
    });
    expect(repeated.success).toBe(false);

    const tooMany = createSurveyRequestSchema.safeParse({
      title: 'Encuesta con demasiadas ejecuciones',
      executionIds: Array.from(
        { length: SURVEY_MAX_EXECUTIONS + 1 },
        (_, index) => `exec-${index + 1}`,
      ),
    });
    expect(tooMany.success).toBe(false);
  });

  it('rejects an update without fields and a text of 2001 characters', () => {
    const emptyUpdate = updateSurveyQuestionRequestSchema.safeParse({});
    expect(emptyUpdate.success).toBe(false);

    const maxValidText = updateSurveyQuestionRequestSchema.safeParse({
      text: 'x'.repeat(SURVEY_QUESTION_TEXT_MAX_LENGTH),
    });
    expect(maxValidText.success).toBe(true);

    const tooLongText = updateSurveyQuestionRequestSchema.safeParse({
      text: 'x'.repeat(SURVEY_QUESTION_TEXT_MAX_LENGTH + 1),
    });
    expect(tooLongText.success).toBe(false);
  });

  it('accepts a null scaleId to remove the scale', () => {
    const result = updateSurveyQuestionRequestSchema.safeParse({
      scaleId: null,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.scaleId).toBeNull();
    }
  });

  it('rejects a reorder with repeated question ids and more than 20 sections', () => {
    const repeatedQuestions = reorderSurveyRequestSchema.safeParse({
      sections: [{ id: 'sec-1', questionIds: ['q-1', 'q-1'] }],
    });
    expect(repeatedQuestions.success).toBe(false);

    const tooManySections = reorderSurveyRequestSchema.safeParse({
      sections: Array.from({ length: SURVEY_MAX_SECTIONS + 1 }, (_, index) => ({
        id: `sec-${index + 1}`,
        questionIds: [],
      })),
    });
    expect(tooManySections.success).toBe(false);
  });

  it('parses a survey with sections of every kind and nullable catalog references', () => {
    const parsed = surveyDtoSchema.safeParse({
      id: 'survey-1',
      sessionId: 'session-1',
      title: 'Encuesta EPIS 2026',
      status: 'DRAFT',
      minParticipation: 60,
      publishedAt: null,
      closedAt: null,
      closeReason: null,
      sessionLinkActive: false,
      createdAt: '2026-11-30T10:00:00.000Z',
      updatedAt: '2026-11-30T10:00:00.000Z',
      sections: [
        {
          id: 'sec-resp',
          kind: 'RESPONDENT',
          title: 'Datos del encuestado',
          order: 1,
          processExecutionId: null,
          processType: null,
          templateVersionId: null,
          catalogVersionId: null,
          questions: [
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
          ],
        },
        {
          id: 'sec-proc',
          kind: 'PROCESS',
          title: 'Medición de Atributos del Graduado',
          order: 2,
          processExecutionId: 'exec-1',
          processType: 'P623',
          templateVersionId: 'tpl-ver-1',
          catalogVersionId: 'cat-ver-1',
          questions: [
            {
              id: 'q-ag-1',
              type: 'AG',
              order: 1,
              text: '¿En qué medida el graduado aplica conocimientos de ingeniería?',
              officialStatement: 'Aplica conocimientos de ingeniería de sistemas.',
              catalogItemCode: 'AG-C01',
              scaleId: 'scale-1',
              scaleName: 'Evidencia 4 niveles',
              required: true,
            },
          ],
        },
        {
          id: 'sec-open',
          kind: 'OPEN',
          title: 'Preguntas abiertas',
          order: 3,
          processExecutionId: null,
          processType: null,
          templateVersionId: null,
          catalogVersionId: null,
          questions: [
            {
              id: 'q-open-1',
              type: 'OPEN',
              order: 1,
              text: 'Sugerencias de mejora para el programa',
              officialStatement: null,
              catalogItemCode: null,
              scaleId: null,
              scaleName: null,
              required: false,
            },
          ],
        },
      ],
    });

    expect(parsed.success).toBe(true);
  });

  it('accepts and rejects the survey question id param', () => {
    expect(surveyQuestionIdParamSchema.safeParse({ id: 'q-1' }).success).toBe(true);
    expect(surveyQuestionIdParamSchema.safeParse({ id: '' }).success).toBe(false);
    expect(surveyQuestionIdParamSchema.safeParse({ id: 'q'.repeat(65) }).success).toBe(false);
    expect(surveyQuestionIdParamSchema.safeParse({ id: 'q-1', extra: true }).success).toBe(false);
  });

  it('accepts and rejects the survey id param', () => {
    expect(surveyIdParamSchema.safeParse({ id: 'survey-1' }).success).toBe(true);
    expect(surveyIdParamSchema.safeParse({ id: '' }).success).toBe(false);
    expect(surveyIdParamSchema.safeParse({ id: 's'.repeat(65) }).success).toBe(false);
    expect(surveyIdParamSchema.safeParse({ id: 'survey-1', extra: true }).success).toBe(false);
  });

  it('validates publishSurveyRequestSchema strictly as an empty object', () => {
    expect(publishSurveyRequestSchema.safeParse({}).success).toBe(true);
    expect(publishSurveyRequestSchema.safeParse({ extra: true }).success).toBe(false);
  });

  it('validates closeSurveyRequestSchema with optional trimmed reason between 10 and 500 chars', () => {
    expect(closeSurveyRequestSchema.safeParse({}).success).toBe(true);

    const valid = closeSurveyRequestSchema.safeParse({
      reason: '  Cierre anticipado por fin de periodo académico  ',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.reason).toBe('Cierre anticipado por fin de periodo académico');
    }

    expect(
      closeSurveyRequestSchema.safeParse({
        reason: 'a'.repeat(SURVEY_CLOSE_REASON_MIN_LENGTH - 1),
      }).success,
    ).toBe(false);
    expect(
      closeSurveyRequestSchema.safeParse({
        reason: '   '.repeat(5),
      }).success,
    ).toBe(false);
    expect(
      closeSurveyRequestSchema.safeParse({
        reason: 'a'.repeat(SURVEY_CLOSE_REASON_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
    expect(closeSurveyRequestSchema.safeParse({ extra: 1 }).success).toBe(false);
  });
});

describe('session link schemas', () => {
  it('accepts a strict boolean request and rejects other shapes', () => {
    expect(setSessionLinkRequestSchema.safeParse({ enabled: true }).success).toBe(true);
    expect(setSessionLinkRequestSchema.safeParse({ enabled: false }).success).toBe(true);
    expect(setSessionLinkRequestSchema.safeParse({}).success).toBe(false);
    expect(setSessionLinkRequestSchema.safeParse({ enabled: 'true' }).success).toBe(false);
    expect(setSessionLinkRequestSchema.safeParse({ enabled: true, extra: 1 }).success).toBe(false);
  });

  it('parses an active and a deactivated response', () => {
    expect(
      sessionLinkResponseSchema.safeParse({
        surveyId: 'survey-1',
        active: true,
        url: 'https://sigoa.example.com/encuesta/sesion/abc',
      }).success,
    ).toBe(true);
    expect(
      sessionLinkResponseSchema.safeParse({ surveyId: 'survey-1', active: false, url: null })
        .success,
    ).toBe(true);
    expect(
      sessionLinkResponseSchema.safeParse({ surveyId: '', active: false, url: null }).success,
    ).toBe(false);
    expect(
      sessionLinkResponseSchema.safeParse({ surveyId: 's', active: true, url: 'no-url' }).success,
    ).toBe(false);
  });

  it('requires sessionLinkActive in the survey dto', () => {
    const base = {
      id: 's',
      sessionId: 'x',
      title: 't',
      status: 'PUBLISHED',
      minParticipation: 1,
      publishedAt: null,
      closedAt: null,
      closeReason: null,
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      sections: [],
    };
    expect(surveyDtoSchema.safeParse(base).success).toBe(false);
    expect(surveyDtoSchema.safeParse({ ...base, sessionLinkActive: true }).success).toBe(true);
  });
});
