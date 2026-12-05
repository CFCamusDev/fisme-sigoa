import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { server } from '@/test/msw/server';
import { getPublicSurvey, submitPublicResponse } from './public-survey';

describe('public-survey API client (HU-038, T-038-16)', () => {
  it('fetches public survey by invitation or session link and parses contract', async () => {
    server.use(
      http.get('*/public/surveys/tok-inv-1', () =>
        HttpResponse.json({
          title: 'Encuesta OE',
          access: {
            via: 'INVITATION',
            requiresRespondentData: false,
            representsInstitution: false,
          },
          sections: [],
        }),
      ),
      http.get('*/public/session-surveys/tok-ses-1', () =>
        HttpResponse.json({
          title: 'Encuesta Sesión',
          access: {
            via: 'SESSION_LINK',
            requiresRespondentData: true,
            representsInstitution: false,
          },
          sections: [],
        }),
      ),
    );

    const inv = await getPublicSurvey({ via: 'INVITATION', token: 'tok-inv-1' });
    expect(inv.access.via).toBe('INVITATION');

    const ses = await getPublicSurvey({ via: 'SESSION_LINK', token: 'tok-ses-1' });
    expect(ses.access.requiresRespondentData).toBe(true);
  });

  it('surfaces 403 and 404 as ApiError without triggering session refresh (R9)', async () => {
    let refreshCalls = 0;
    server.use(
      http.post('*/auth/refresh', () => {
        refreshCalls += 1;
        return HttpResponse.json({}, { status: 401 });
      }),
      http.get('*/public/surveys/tok-404', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'La encuesta no está disponible' } },
          { status: 404 },
        ),
      ),
      http.post('*/public/session-surveys/tok-403/responses', () =>
        HttpResponse.json(
          {
            error: {
              code: 'FORBIDDEN',
              message: 'No es posible registrar tu respuesta con estos datos.',
            },
          },
          { status: 403 },
        ),
      ),
    );

    await expect(getPublicSurvey({ via: 'INVITATION', token: 'tok-404' })).rejects.toBeInstanceOf(
      ApiError,
    );
    await expect(
      submitPublicResponse({
        via: 'SESSION_LINK',
        token: 'tok-403',
        body: {
          declarationAccepted: true,
          respondent: { fullName: 'Lucía', dni: '12345678', position: 'Egresada' },
          answers: [],
        },
      }),
    ).rejects.toBeInstanceOf(ApiError);

    expect(refreshCalls).toBe(0);
  });
});
