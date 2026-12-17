import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ParticipationPanel } from './ParticipationPanel';

const PERMISSIONS = [{ code: 'encuesta.ver', scope: 'GLOBAL' as const }];

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function makeParticipation(overrides: Record<string, unknown> = {}) {
  return {
    surveyId: 'survey-1',
    surveyStatus: 'PUBLISHED',
    invited: 10,
    answered: 1,
    pending: 8,
    expired: 1,
    minRequired: 3,
    remainingToMinimum: 2,
    minimumReached: false,
    generatedAt: '2026-12-02T15:00:00.000Z',
    ...overrides,
  };
}

describe('ParticipationPanel (HU-039, T-039-09, CA1, CA2)', () => {
  it('shows invited, answered, pending and the minimum required', async () => {
    server.use(
      http.get('*/surveys/survey-1/participation', () =>
        HttpResponse.json(makeParticipation(), { status: 200 }),
      ),
    );

    renderWithProviders(<ParticipationPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    expect(await screen.findByText('Invitados')).toBeInTheDocument();
    expect(screen.getByText('Respondidos')).toBeInTheDocument();
    expect(screen.getByText('Pendientes')).toBeInTheDocument();
    expect(screen.getByText('Vencidos')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
    expect(screen.getByText(/Mínimo requerido: 3 respuestas/)).toBeInTheDocument();
    expect(screen.getByText(/Faltan 2 respuestas para el mínimo/)).toBeInTheDocument();
    expect(screen.getByText('1 de 3 respuestas mínimas')).toBeInTheDocument();
    expect(
      screen.getByRole('progressbar', { name: 'Avance hacia el mínimo de respuestas' }),
    ).toHaveAttribute('aria-valuenow', '33');
  });

  it('shows the minimum reached state with text', async () => {
    server.use(
      http.get('*/surveys/survey-1/participation', () =>
        HttpResponse.json(
          makeParticipation({ answered: 4, remainingToMinimum: 0, minimumReached: true }),
          { status: 200 },
        ),
      ),
    );

    renderWithProviders(<ParticipationPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    expect(await screen.findByText('Mínimo alcanzado')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('updates the answered counter after the manual refresh', async () => {
    const user = userEvent.setup();
    let calls = 0;
    const gate = createGate();
    server.use(
      http.get('*/surveys/survey-1/participation', async () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json(makeParticipation({ answered: 1 }), { status: 200 });
        }
        await gate.promise;
        return HttpResponse.json(
          makeParticipation({ answered: 2, remainingToMinimum: 1, pending: 7 }),
          { status: 200 },
        );
      }),
    );

    renderWithProviders(<ParticipationPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    expect(await screen.findByText('1 de 3 respuestas mínimas')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Actualizar' }));
    const busy = await screen.findByRole('button', { name: 'Actualizando…' });
    expect(busy).toBeDisabled();
    gate.release();

    expect(await screen.findByText('2 de 3 respuestas mínimas')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
    expect(calls).toBe(2);
  });

  it('renders loading, empty and error states', async () => {
    const gate = createGate();
    server.use(
      http.get('*/surveys/survey-1/participation', async () => {
        await gate.promise;
        return HttpResponse.json(
          makeParticipation({
            invited: 0,
            answered: 0,
            pending: 0,
            expired: 0,
            remainingToMinimum: 3,
          }),
          { status: 200 },
        );
      }),
    );

    const first = renderWithProviders(<ParticipationPanel surveyId="survey-1" />, {
      permissions: PERMISSIONS,
    });

    expect((await screen.findAllByText('Cargando participación…')).length).toBeGreaterThanOrEqual(
      1,
    );
    gate.release();
    expect(await screen.findByText('Aún no hay invitaciones ni respuestas.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
    first.unmount();

    server.use(
      http.get('*/surveys/survey-1/participation', () =>
        HttpResponse.json({ code: 'INTERNAL_ERROR', message: 'Fallo temporal' }, { status: 500 }),
      ),
    );

    renderWithProviders(<ParticipationPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    expect(await screen.findByText('No se pudo cargar la participación')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reintentar/ })).toBeInTheDocument();
  });

  it('explains that pending and expired count invited members without a response', async () => {
    server.use(
      http.get('*/surveys/survey-1/participation', () =>
        HttpResponse.json(makeParticipation({}), { status: 200 }),
      ),
    );

    renderWithProviders(<ParticipationPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    expect(await screen.findByText(/invitados que aún no respondieron/i)).toBeInTheDocument();
  });

  it('shows the early close warning when the survey is closed below minimum', async () => {
    server.use(
      http.get('*/surveys/survey-1/participation', () =>
        HttpResponse.json(
          makeParticipation({
            answered: 1,
            minRequired: 3,
            remainingToMinimum: 2,
            minimumReached: false,
          }),
          { status: 200 },
        ),
      ),
    );

    renderWithProviders(
      <ParticipationPanel
        surveyId="survey-1"
        status="CLOSED"
        closeReason="Cierre por fin de semestre"
      />,
      { permissions: PERMISSIONS },
    );

    expect(
      await screen.findByText(
        'Cierre anticipado: 1 de 3 respuestas mínimas. Motivo: Cierre por fin de semestre',
      ),
    ).toBeInTheDocument();
  });

  it('shows missing responses only while published', async () => {
    server.use(
      http.get('*/surveys/survey-1/participation', () =>
        HttpResponse.json(
          makeParticipation({
            surveyStatus: 'PUBLISHED',
            answered: 1,
            minRequired: 3,
            remainingToMinimum: 2,
            minimumReached: false,
          }),
          { status: 200 },
        ),
      ),
    );

    renderWithProviders(<ParticipationPanel surveyId="survey-1" status="PUBLISHED" />, {
      permissions: PERMISSIONS,
    });

    expect(await screen.findByText(/Faltan 2 respuestas para el mínimo/)).toBeInTheDocument();
  });

  it('shows only the early close notice when closed without the minimum', async () => {
    server.use(
      http.get('*/surveys/survey-1/participation', () =>
        HttpResponse.json(
          makeParticipation({
            surveyStatus: 'CLOSED',
            answered: 1,
            minRequired: 3,
            remainingToMinimum: 2,
            minimumReached: false,
          }),
          { status: 200 },
        ),
      ),
    );

    renderWithProviders(
      <ParticipationPanel
        surveyId="survey-1"
        status="CLOSED"
        closeReason="Cierre por fin de semestre"
      />,
      { permissions: PERMISSIONS },
    );

    expect(
      await screen.findByText(
        'Cierre anticipado: 1 de 3 respuestas mínimas. Motivo: Cierre por fin de semestre',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Faltan .* para el mínimo/)).not.toBeInTheDocument();
  });

  it('shows minimum reached when closed with the minimum', async () => {
    server.use(
      http.get('*/surveys/survey-1/participation', () =>
        HttpResponse.json(
          makeParticipation({
            surveyStatus: 'CLOSED',
            answered: 3,
            minRequired: 3,
            remainingToMinimum: 0,
            minimumReached: true,
          }),
          { status: 200 },
        ),
      ),
    );

    renderWithProviders(<ParticipationPanel surveyId="survey-1" status="CLOSED" />, {
      permissions: PERMISSIONS,
    });

    expect(await screen.findByText('Mínimo alcanzado')).toBeInTheDocument();
    expect(screen.queryByText(/Faltan .* para el mínimo/)).not.toBeInTheDocument();
  });
});
