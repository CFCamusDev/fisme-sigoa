import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders as renderWithBase } from '@/test/render';
import { makeMinutes } from '../test/minutes-fixtures';
import { MinutesPage } from './minutes-page';

const CAN_EDIT = [
  { code: 'acta.ver', scope: 'GLOBAL' as const },
  { code: 'acta.editar', scope: 'GLOBAL' as const },
];
const CAN_VIEW_ONLY = [{ code: 'acta.ver', scope: 'GLOBAL' as const }];

/** El cliente de pruebas por defecto recolecta al instante los permisos sembrados antes de que la ruta monte. */
function renderWithProviders(ui: React.ReactElement, options: { permissions: typeof CAN_EDIT }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return renderWithBase(ui, { ...options, queryClient });
}

const notFound = () =>
  HttpResponse.json({ error: { code: 'NOT_FOUND', message: 'Sin acta.' } }, { status: 404 });

describe('MinutesPage (HU-042, T-042-21, RF-042, RNF-036)', () => {
  it('shows the loading state and then the empty state with the generate action', async () => {
    server.use(http.get('*/sessions/sess-1/minutes', notFound));

    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_EDIT });

    expect(await screen.findByText('Esta sesión todavía no tiene acta')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Generar acta' })).toBeEnabled();
  }, 5_000);

  it('hides the generate action without acta.editar', async () => {
    server.use(http.get('*/sessions/sess-1/minutes', notFound));

    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_VIEW_ONLY });

    expect(await screen.findByText('No tienes permiso para generar actas.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generar acta' })).not.toBeInTheDocument();
  }, 5_000);

  it('generates the minutes and shows its number and draft status', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/sessions/sess-1/minutes', notFound),
      http.post('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(makeMinutes(), { status: 201 }),
      ),
    );
    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_EDIT });

    await user.click(await screen.findByRole('button', { name: 'Generar acta' }));

    expect(await screen.findByText('Acta N.° AM-EPIS-01/2026')).toBeInTheDocument();
    expect(screen.getByText('Borrador')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generar acta' })).not.toBeInTheDocument();
  }, 5_000);

  it('sends a single request on a double click and disables the button while in flight', async () => {
    const user = userEvent.setup();
    let requests = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/sessions/sess-1/minutes', notFound),
      http.post('*/sessions/sess-1/minutes', async () => {
        requests += 1;
        await gate;
        return HttpResponse.json(makeMinutes(), { status: 201 });
      }),
    );
    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_EDIT });

    await user.dblClick(await screen.findByRole('button', { name: 'Generar acta' }));

    const busy = await screen.findByRole('button', { name: 'Generando acta…' });
    expect(busy).toBeDisabled();
    await waitFor(() => expect(requests).toBe(1));
    release();
    expect(await screen.findByText('Acta N.° AM-EPIS-01/2026')).toBeInTheDocument();
    expect(requests).toBe(1);
  }, 5_000);

  it('shows the server message and re-enables the button when generation conflicts', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/sessions/sess-1/minutes', notFound),
      http.post('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'Todas las encuestas de la sesión deben estar cerradas.',
            },
          },
          { status: 409 },
        ),
      ),
    );
    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_EDIT });

    await user.click(await screen.findByRole('button', { name: 'Generar acta' }));

    expect(
      await screen.findByText('Todas las encuestas de la sesión deben estar cerradas.'),
    ).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Generar acta' });
    await waitFor(() => expect(button).toBeEnabled());
    expect(button).toHaveFocus();
  }, 5_000);

  it('shows the template version used', async () => {
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(makeMinutes())));

    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_VIEW_ONLY });

    expect(await screen.findByText(/Acta de sesión · versión 2/)).toBeInTheDocument();
  }, 5_000);

  it('shows general information, agenda, attendees, results and contributions', async () => {
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(makeMinutes())));

    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_VIEW_ONLY });

    await screen.findByText('Acta N.° AM-EPIS-01/2026');
    const general = screen.getByRole('region', { name: 'Información general' });
    expect(within(general).getByText('10/12/2026')).toBeInTheDocument();
    expect(within(general).getByText('Presencial')).toBeInTheDocument();
    expect(within(general).getByText('Persona Convocante')).toBeInTheDocument();
    const agenda = screen.getByRole('region', { name: 'Agenda' });
    expect(within(agenda).getAllByRole('listitem')).toHaveLength(2);
    const attendees = screen.getByRole('region', { name: 'Asistentes' });
    expect(within(attendees).getByRole('cell', { name: 'Ana Prueba' })).toBeInTheDocument();
    expect(screen.getByText('No hay resultados registrados.')).toBeInTheDocument();
    const contributions = screen.getByRole('region', { name: 'Aportes' });
    expect(within(contributions).getByText(/¿Qué mejorarías\?/)).toBeInTheDocument();
    expect(
      within(contributions).getByText('Pregunta abierta', { exact: false }),
    ).toBeInTheDocument();
  }, 5_000);

  it('handles minutes without attendees or contributions', async () => {
    const base = makeMinutes();
    server.use(
      http.get('*/sessions/sess-1/minutes', () =>
        HttpResponse.json({
          ...base,
          content: { ...base.content, attendees: [], agenda: [] },
          contributions: [],
        }),
      ),
    );

    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_VIEW_ONLY });

    expect(await screen.findByText('No se registraron asistentes.')).toBeInTheDocument();
    expect(screen.getByText('La agenda no tiene puntos.')).toBeInTheDocument();
    expect(screen.getByText('El acta todavía no tiene aportes.')).toBeInTheDocument();
  }, 5_000);

  it('shows an error state with retry when loading fails', async () => {
    const user = userEvent.setup();
    let attempts = 0;
    server.use(
      http.get('*/sessions/sess-1/minutes', () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.json({ error: { code: 'INTERNAL', message: 'fallo' } }, { status: 500 })
          : HttpResponse.json(makeMinutes());
      }),
    );
    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_VIEW_ONLY });

    expect(await screen.findByText('No se pudo cargar el acta')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Acta N.° AM-EPIS-01/2026')).toBeInTheDocument();
  }, 5_000);

  it('links back to the sessions list', async () => {
    server.use(http.get('*/sessions/sess-1/minutes', notFound));

    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_VIEW_ONLY });

    expect(await screen.findByRole('link', { name: /Volver a sesiones/ })).toBeInTheDocument();
  }, 5_000);

  it('lists frozen evidences and omitted count notice when the minutes is in review or signed', async () => {
    const signed = makeMinutes({
      status: 'SIGNED',
      reviewSnapshot: {
        frozenAt: '2026-12-12T09:00:00.000Z',
        signers: [{ fullName: 'Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
        evidences: [
          {
            evidenceId: 'ev-1',
            order: 1,
            description: 'Foto de asistentes',
            fileName: 'asistentes.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 2048,
          },
        ],
        omittedEvidenceCount: 2,
      },
    });
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(signed)));

    renderWithProviders(<MinutesPage sessionId="sess-1" />, { permissions: CAN_VIEW_ONLY });

    expect(await screen.findByText('Evidencias fotográficas')).toBeInTheDocument();
    expect(screen.getByText('Foto de asistentes')).toBeInTheDocument();
    expect(screen.getByText(/asistentes\.jpg/)).toBeInTheDocument();
    expect(
      screen.getByText(
        '2 evidencia(s) no se incluyó(yeron) en el PDF por superar el límite de cantidad o de peso.',
      ),
    ).toBeInTheDocument();
  }, 5_000);
});
