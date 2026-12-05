import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { PublicSurveyPage } from './PublicSurveyPage';

function renderWithQuery(ui: React.ReactElement, strict = false) {
  const queryClient = createTestQueryClient();
  const content = <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>;
  return render(strict ? <StrictMode>{content}</StrictMode> : content);
}

const SAMPLE_INVITATION_SURVEY = {
  title: 'Encuesta de validación OE 2026',
  access: {
    via: 'INVITATION' as const,
    requiresRespondentData: false,
    representsInstitution: false,
  },
  sections: [
    {
      id: 'sec-resp',
      kind: 'RESPONDENT' as const,
      title: 'Confirmación',
      questions: [
        {
          id: 'q-decl',
          type: 'DECLARATION' as const,
          text: 'Acepto participar',
          required: true,
          scale: null,
        },
      ],
    },
    {
      id: 'sec-oe',
      kind: 'PROCESS' as const,
      title: 'Objetivos Educacionales',
      questions: [
        {
          id: 'q-oe1',
          type: 'OE' as const,
          text: 'Evalúe OEP1',
          required: true,
          scale: {
            levels: [{ id: 'lvl-4', label: 'Alto', value: 4 }],
          },
        },
      ],
    },
  ],
};

describe('PublicSurveyPage (HU-038, T-038-31)', () => {
  it('loads the survey once under StrictMode and never renders the token on screen', async () => {
    let getCalls = 0;
    const secretToken = 'secret-invitation-token-1234567890abcd';

    server.use(
      http.get(`*/public/surveys/${secretToken}`, () => {
        getCalls += 1;
        return HttpResponse.json(SAMPLE_INVITATION_SURVEY);
      }),
    );

    renderWithQuery(<PublicSurveyPage via="INVITATION" token={secretToken} />, true);

    expect(
      await screen.findByRole('heading', { name: 'Encuesta de validación OE 2026' }),
    ).toBeInTheDocument();
    expect(getCalls).toBe(1);
    expect(document.body.textContent).not.toContain(secretToken);
  });

  it('renders the form in a single column without fixed widths', async () => {
    const token = 'token-layout-1234567890abcdef0123456';
    server.use(
      http.get(`*/public/surveys/${token}`, () => HttpResponse.json(SAMPLE_INVITATION_SURVEY)),
    );

    const { container } = renderWithQuery(<PublicSurveyPage via="INVITATION" token={token} />);

    await screen.findByRole('button', { name: 'Enviar respuesta' });

    const html = container.innerHTML;
    expect(html).not.toMatch(/\bw-\[\d+px\]/);
    expect(html).not.toMatch(/\bmin-w-(?!0\b)/);
    expect(container.querySelector('table')).toBeNull();
    expect(container.querySelector('.max-w-xl')).not.toBeNull();
  });

  it('shows success state without form after valid submission', async () => {
    const user = userEvent.setup();
    const token = 'token-submit-1234567890abcdef0123456';

    server.use(
      http.get(`*/public/surveys/${token}`, () => HttpResponse.json(SAMPLE_INVITATION_SURVEY)),
      http.post(`*/public/surveys/${token}/responses`, () =>
        HttpResponse.json({ submitted: true }, { status: 201 }),
      ),
    );

    renderWithQuery(<PublicSurveyPage via="INVITATION" token={token} />);

    await screen.findByRole('button', { name: 'Enviar respuesta' });
    await user.click(screen.getByRole('radio', { name: /Alto/i }));
    await user.click(screen.getByRole('checkbox', { name: /Acepto participar/i }));
    await user.click(screen.getByRole('button', { name: 'Enviar respuesta' }));

    expect(
      await screen.findByRole('heading', { name: 'Gracias, registramos tu respuesta' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar respuesta' })).not.toBeInTheDocument();
  });

  it('handles 409 already answered, 404 unavailable, 429 retry button, and 403 keeping form editable', async () => {
    const user = userEvent.setup();

    server.use(
      http.get('*/public/surveys/tok-409-0123456789abcdef0123', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'Ya registramos tu respuesta' } },
          { status: 409 },
        ),
      ),
      http.get('*/public/surveys/tok-404-0123456789abcdef0123', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'La encuesta no está disponible' } },
          { status: 404 },
        ),
      ),
    );

    const { unmount } = renderWithQuery(
      <PublicSurveyPage via="INVITATION" token="tok-409-0123456789abcdef0123" />,
    );
    expect(await screen.findByText('Ya registramos tu respuesta')).toBeInTheDocument();
    unmount();

    const { unmount: unmount404 } = renderWithQuery(
      <PublicSurveyPage via="INVITATION" token="tok-404-0123456789abcdef0123" />,
    );
    expect(await screen.findByText('La encuesta no está disponible')).toBeInTheDocument();
    unmount404();

    let attempts = 0;
    server.use(
      http.get('*/public/surveys/tok-429-0123456789abcdef0123', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json(
            { error: { code: 'TOO_MANY_REQUESTS', message: 'Demasiadas solicitudes' } },
            { status: 429 },
          );
        }
        return HttpResponse.json(SAMPLE_INVITATION_SURVEY);
      }),
    );

    const { unmount: unmount429 } = renderWithQuery(
      <PublicSurveyPage via="INVITATION" token="tok-429-0123456789abcdef0123" />,
    );
    const retryButton = await screen.findByRole('button', { name: 'Reintentar' });
    expect(attempts).toBe(1);
    await user.click(retryButton);
    expect(
      await screen.findByRole('heading', { name: 'Encuesta de validación OE 2026' }),
    ).toBeInTheDocument();
    unmount429();

    const sessionToken = 'tok-403-0123456789abcdef0123';
    server.use(
      http.get(`*/public/session-surveys/${sessionToken}`, () =>
        HttpResponse.json({
          ...SAMPLE_INVITATION_SURVEY,
          access: {
            via: 'SESSION_LINK',
            requiresRespondentData: true,
            representsInstitution: false,
          },
        }),
      ),
      http.post(`*/public/session-surveys/${sessionToken}/responses`, () =>
        HttpResponse.json(
          {
            error: {
              code: 'FORBIDDEN',
              message:
                'No es posible registrar tu respuesta con estos datos. Si ya respondiste desde tu invitación, no necesitas hacerlo de nuevo',
            },
          },
          { status: 403 },
        ),
      ),
    );

    renderWithQuery(<PublicSurveyPage via="SESSION_LINK" token={sessionToken} />);
    await screen.findByLabelText(/DNI/i);
    await user.type(screen.getByLabelText(/Nombres y apellidos/i), 'Lucía Paredes');
    await user.type(screen.getByLabelText(/DNI/i), '99999999');
    await user.type(screen.getByLabelText(/Cargo o condición/i), 'Egresada');
    await user.click(screen.getByRole('radio', { name: /Alto/i }));
    await user.click(screen.getByRole('checkbox', { name: /Acepto participar/i }));
    await user.click(screen.getByRole('button', { name: 'Enviar respuesta' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'No es posible registrar tu respuesta con estos datos.',
      );
    });
    expect(screen.getByRole('button', { name: 'Enviar respuesta' })).toBeEnabled();
  });
});
