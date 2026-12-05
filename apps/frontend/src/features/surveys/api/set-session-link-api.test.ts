import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { setSessionLink } from './set-session-link';

describe('setSessionLink API client (HU-037, T-037-05)', () => {
  it('posts the enabled flag and parses the url', async () => {
    let sentBody: unknown = null;
    server.use(
      http.post('*/surveys/survey-1/session-link', async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json({
          surveyId: 'survey-1',
          active: true,
          url: 'https://sigoa.example.com/encuesta/sesion/abc',
        });
      }),
    );

    const result = await setSessionLink({ surveyId: 'survey-1', enabled: true });

    expect(sentBody).toEqual({ enabled: true });
    expect(result).toEqual({
      surveyId: 'survey-1',
      active: true,
      url: 'https://sigoa.example.com/encuesta/sesion/abc',
    });
  });

  it('parses a deactivated response without url', async () => {
    server.use(
      http.post('*/surveys/survey-1/session-link', () =>
        HttpResponse.json({ surveyId: 'survey-1', active: false, url: null }),
      ),
    );

    const result = await setSessionLink({ surveyId: 'survey-1', enabled: false });

    expect(result).toEqual({ surveyId: 'survey-1', active: false, url: null });
  });

  it('rejects a response that does not match the contract', async () => {
    server.use(
      http.post('*/surveys/survey-1/session-link', () =>
        HttpResponse.json({ surveyId: 'survey-1', active: true, url: 'no-es-url' }),
      ),
    );

    await expect(setSessionLink({ surveyId: 'survey-1', enabled: true })).rejects.toThrow();
  });
});
