import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SurveyDto } from '@sigoa/shared';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import {
  SAMPLE_RESPONSE_SCALES,
  SAMPLE_SURVEY_DTO,
  makeSessionSurveysResponse,
} from '../test/surveys-fixtures';
import { SurveyBuilderPage } from './SurveyBuilderPage';

const LINK_PERMISSIONS = [
  { code: 'encuesta.ver', scope: 'GLOBAL' as const },
  { code: 'encuesta.publicar', scope: 'GLOBAL' as const },
];

const URL = 'https://sigoa.example.com/encuesta/sesion/token-de-prueba';

function publishedSurvey(sessionLinkActive: boolean): SurveyDto {
  return {
    ...SAMPLE_SURVEY_DTO,
    status: 'PUBLISHED',
    publishedAt: '2026-12-01T12:00:00.000Z',
    sessionLinkActive,
  };
}

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function useSurveys(survey: SurveyDto) {
  server.use(
    http.get('*/response-scales', () => HttpResponse.json({ items: SAMPLE_RESPONSE_SCALES })),
    http.get('*/sessions/:sessionId/surveys', () =>
      HttpResponse.json(makeSessionSurveysResponse([survey])),
    ),
  );
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Enlace de sesión' }));
  return await screen.findByRole('dialog', { name: 'Enlace de sesión' });
}

describe('SessionLinkDialog (HU-037, T-037-10, CA1)', () => {
  it('shows the url and the qr code to project after activating the link', async () => {
    useSurveys(publishedSurvey(false));
    let sentBody: unknown = null;
    server.use(
      http.post('*/surveys/survey-1/session-link', async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json({ surveyId: 'survey-1', active: true, url: URL });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: LINK_PERMISSIONS,
    });

    await openDialog(user);
    expect(screen.getByText(/activa el enlace para mostrar el código qr/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Activar enlace' }));

    const field = await screen.findByLabelText('Dirección del enlace');
    expect(field).toHaveValue(URL);
    expect(field).toHaveAttribute('readonly');
    expect(screen.getByRole('img', { name: 'Código QR del enlace de la encuesta' })).toBeVisible();
    expect(sentBody).toEqual({ enabled: true });
    expect(screen.getByRole('button', { name: 'Generar nuevo enlace' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Desactivar enlace' })).toBeEnabled();
  });

  it('copies the url to the clipboard and announces it', async () => {
    useSurveys(publishedSurvey(false));
    server.use(
      http.post('*/surveys/survey-1/session-link', () =>
        HttpResponse.json({ surveyId: 'survey-1', active: true, url: URL }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: LINK_PERMISSIONS,
    });
    await openDialog(user);
    await user.click(screen.getByRole('button', { name: 'Activar enlace' }));
    await screen.findByLabelText('Dirección del enlace');

    await user.click(screen.getByRole('button', { name: /copiar/i }));

    expect(await screen.findByText('Enlace copiado.')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(URL);
  });

  it('tells that an already active link cannot be shown again and offers a new one', async () => {
    useSurveys(publishedSurvey(true));
    server.use(
      http.post('*/surveys/survey-1/session-link', () =>
        HttpResponse.json({ surveyId: 'survey-1', active: true, url: URL }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: LINK_PERMISSIONS,
    });

    await openDialog(user);
    expect(screen.getByText(/la dirección no se puede volver a mostrar/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('Dirección del enlace')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /código qr/i })).not.toBeInTheDocument();
    expect(screen.getByText(/el anterior deja de funcionar de inmediato/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Generar nuevo enlace' }));

    expect(await screen.findByLabelText('Dirección del enlace')).toHaveValue(URL);
  });

  it('deactivates the link and goes back to the activation state', async () => {
    useSurveys(publishedSurvey(true));
    let sentBody: unknown = null;
    server.use(
      http.post('*/surveys/survey-1/session-link', async ({ request }) => {
        sentBody = await request.json();
        return HttpResponse.json({ surveyId: 'survey-1', active: false, url: null });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: LINK_PERMISSIONS,
    });
    await openDialog(user);

    await user.click(screen.getByRole('button', { name: 'Desactivar enlace' }));

    expect(await screen.findByRole('button', { name: 'Activar enlace' })).toBeEnabled();
    expect(sentBody).toEqual({ enabled: false });
    expect(screen.queryByRole('img', { name: /código qr/i })).not.toBeInTheDocument();
  });

  it('shows the error of the api and keeps the dialog usable', async () => {
    useSurveys(publishedSurvey(false));
    server.use(
      http.post('*/surveys/survey-1/session-link', () =>
        HttpResponse.json(
          { code: 'CONFLICT', message: 'La encuesta no está publicada.' },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: LINK_PERMISSIONS,
    });
    await openDialog(user);

    await user.click(screen.getByRole('button', { name: 'Activar enlace' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /conflicto al procesar la solicitud/i,
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Activar enlace' })).toBeEnabled(),
    );
  });

  it('disables the actions while the request is in flight and sends a single post', async () => {
    useSurveys(publishedSurvey(false));
    const gate = createGate();
    let postCalls = 0;
    server.use(
      http.post('*/surveys/survey-1/session-link', async () => {
        postCalls += 1;
        await gate.promise;
        return HttpResponse.json({ surveyId: 'survey-1', active: true, url: URL });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: LINK_PERMISSIONS,
    });
    await openDialog(user);

    await user.click(screen.getByRole('button', { name: 'Activar enlace' }));

    const pending = await screen.findByRole('button', { name: 'Activando…' });
    expect(pending).toBeDisabled();
    await user.click(pending);

    gate.release();
    expect(await screen.findByLabelText('Dirección del enlace')).toHaveValue(URL);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Generar nuevo enlace' })).toBeEnabled(),
    );
    expect(postCalls).toBe(1);
  });

  it('hides the session link button without the encuesta.publicar permission', async () => {
    useSurveys(publishedSurvey(false));
    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: [{ code: 'encuesta.ver', scope: 'GLOBAL' as const }],
    });

    expect(
      await screen.findByRole('heading', { name: SAMPLE_SURVEY_DTO.title }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enlace de sesión' })).not.toBeInTheDocument();
  });

  it('does not offer the session link for a draft survey', async () => {
    useSurveys({ ...SAMPLE_SURVEY_DTO, status: 'DRAFT', sessionLinkActive: false });
    renderWithProviders(<SurveyBuilderPage sessionId="sess-1" />, {
      withRouter: true,
      permissions: LINK_PERMISSIONS,
    });

    expect(
      await screen.findByRole('heading', { name: SAMPLE_SURVEY_DTO.title }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enlace de sesión' })).not.toBeInTheDocument();
  });
});
