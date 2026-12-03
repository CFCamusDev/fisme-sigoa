import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { getSurveyResults } from './get-survey-results';
import { surveyResultsFixture } from '../test/surveys-fixtures';

describe('survey results API client (HU-040, T-040-06)', () => {
  it('parses the response and encodes the identifier', async () => {
    let seenUrl = '';
    server.use(
      http.get('*/surveys/*/results', ({ request }) => {
        seenUrl = request.url;
        return HttpResponse.json(surveyResultsFixture(), { status: 200 });
      }),
    );

    const result = await getSurveyResults('srv/1');

    expect(result).toEqual(surveyResultsFixture());
    expect(seenUrl).toContain('/surveys/srv%2F1/results');
  });

  it('rejects a malformed response', async () => {
    server.use(
      http.get('*/surveys/*/results', () =>
        HttpResponse.json({ ...surveyResultsFixture(), totalRespondents: -1 }, { status: 200 }),
      ),
    );

    await expect(getSurveyResults('srv-1')).rejects.toBeDefined();
  });
});
