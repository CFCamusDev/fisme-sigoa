import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import {
  SAMPLE_AG_QUESTION,
  SAMPLE_SURVEY_DTO,
  makeSessionSurveysResponse,
} from '../test/surveys-fixtures';
import { closeSurvey } from './close-survey';
import { createSurvey } from './create-survey';
import { getSessionSurveys } from './get-session-surveys';
import { publishSurvey } from './publish-survey';
import { reorderSurvey } from './reorder-survey';
import { updateSurveyQuestion } from './update-survey-question';

describe('surveys API client (T-034-19)', () => {
  it('parses the survey list', async () => {
    server.use(
      http.get('*/sessions/sess-1/surveys', () =>
        HttpResponse.json(makeSessionSurveysResponse(), { status: 200 }),
      ),
    );

    const response = await getSessionSurveys('sess-1');
    expect(response.items).toHaveLength(1);
    expect(response.items[0]?.id).toBe('survey-1');
  });

  it('posts the title to the session', async () => {
    let sentBody: unknown = null;
    server.use(
      http.post('*/sessions/sess-1/surveys', async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json(SAMPLE_SURVEY_DTO, { status: 201 });
      }),
    );

    const created = await createSurvey({
      sessionId: 'sess-1',
      data: { title: 'Encuesta empleadores 2026' },
    });
    expect(sentBody).toEqual({ title: 'Encuesta empleadores 2026' });
    expect(created.id).toBe('survey-1');
  });

  it('patches only the changed fields', async () => {
    let sentBody: unknown = null;
    server.use(
      http.patch('*/survey-questions/q-ag-1', async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json({ ...SAMPLE_AG_QUESTION, text: 'Texto editado' }, { status: 200 });
      }),
    );

    const updated = await updateSurveyQuestion({
      questionId: 'q-ag-1',
      data: { text: 'Texto editado' },
    });
    expect(sentBody).toEqual({ text: 'Texto editado' });
    expect(updated.text).toBe('Texto editado');
  });

  it('puts the complete order', async () => {
    let sentBody: unknown = null;
    server.use(
      http.put('*/surveys/survey-1/order', async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json(SAMPLE_SURVEY_DTO, { status: 200 });
      }),
    );

    const payload = {
      sections: [{ id: 'sec-resp', questionIds: ['q-name'] }],
    };
    const reordered = await reorderSurvey({ surveyId: 'survey-1', data: payload });
    expect(sentBody).toEqual(payload);
    expect(reordered.id).toBe('survey-1');
  });

  it('rejects a malformed response', async () => {
    server.use(
      http.get('*/sessions/sess-1/surveys', () =>
        HttpResponse.json({ unexpected: true }, { status: 200 }),
      ),
    );

    await expect(getSessionSurveys('sess-1')).rejects.toThrow();
  });

  it('posts publish with an empty body and parses the updated survey', async () => {
    let sentBody: unknown = null;
    server.use(
      http.post('*/surveys/survey-1/publish', async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json(
          {
            ...SAMPLE_SURVEY_DTO,
            status: 'PUBLISHED',
            publishedAt: '2026-12-01T12:00:00.000Z',
          },
          { status: 200 },
        );
      }),
    );

    const published = await publishSurvey('survey-1');
    expect(sentBody).toEqual({});
    expect(published.status).toBe('PUBLISHED');
    expect(published.publishedAt).toBe('2026-12-01T12:00:00.000Z');
  });

  it('posts close with optional reason and parses the closed survey', async () => {
    let sentBody: unknown = null;
    server.use(
      http.post('*/surveys/survey-1/close', async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json(
          {
            ...SAMPLE_SURVEY_DTO,
            status: 'CLOSED',
            publishedAt: '2026-12-01T12:00:00.000Z',
            closedAt: '2026-12-01T18:00:00.000Z',
            closeReason: 'Cierre por fin de periodo académico',
          },
          { status: 200 },
        );
      }),
    );

    const closed = await closeSurvey({
      surveyId: 'survey-1',
      data: { reason: 'Cierre por fin de periodo académico' },
    });
    expect(sentBody).toEqual({ reason: 'Cierre por fin de periodo académico' });
    expect(closed.status).toBe('CLOSED');
    expect(closed.closeReason).toBe('Cierre por fin de periodo académico');
  });
});
