import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { getSurveyParticipation } from './get-survey-participation';

const sample = {
  surveyId: 'srv-1',
  surveyStatus: 'PUBLISHED' as const,
  invited: 10,
  answered: 4,
  pending: 5,
  expired: 1,
  minRequired: 3,
  remainingToMinimum: 0,
  minimumReached: true,
  generatedAt: '2026-12-02T15:00:00.000Z',
};

describe('survey participation API client (HU-039, T-039-05)', () => {
  it('parses the response and encodes the identifier', async () => {
    let seenUrl = '';
    server.use(
      http.get('*/surveys/*/participation', ({ request }) => {
        seenUrl = request.url;
        return HttpResponse.json(sample, { status: 200 });
      }),
    );

    const result = await getSurveyParticipation('srv/1');

    expect(result).toEqual(sample);
    expect(seenUrl).toContain('/surveys/srv%2F1/participation');
  });

  it('rejects a malformed response', async () => {
    server.use(
      http.get('*/surveys/*/participation', () =>
        HttpResponse.json({ ...sample, answered: -1 }, { status: 200 }),
      ),
    );

    await expect(getSurveyParticipation('srv-1')).rejects.toThrow();
  });
});
