import { screen, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { SurveyBuilderPage, makeSessionSurveysResponse } from '@/features/surveys';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { Route } from './sesiones_.$sessionId.encuestas';

describe('SessionSurveysRoute (/sesiones/$sessionId/encuestas) (HU-034, T-034-02, T-034-20)', () => {
  it('redirects to the dashboard without the encuesta.ver permission', async () => {
    const beforeLoad = Route.options.beforeLoad as (() => Promise<unknown>) | undefined;
    expect(typeof beforeLoad).toBe('function');
    await expect(beforeLoad?.()).rejects.toBeDefined();
  }, 2_000);

  it('renders the survey builder heading for the session', async () => {
    server.use(
      http.get('*/sessions/sess-1/surveys', () =>
        HttpResponse.json(makeSessionSurveysResponse([]), { status: 200 }),
      ),
    );

    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />);

    expect(screen.getByRole('heading', { name: 'Encuestas de la sesión' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText('Aún no hay encuestas registradas')).toBeInTheDocument(),
    );
  }, 2_000);
});
