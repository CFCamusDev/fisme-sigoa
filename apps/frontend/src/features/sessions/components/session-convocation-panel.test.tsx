import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import {
  SAMPLE_SESSION_DTO,
  makeConvocationDto,
  makeConvocationOverview,
} from '../test/sessions-fixtures';
import { SessionConvocationPanel } from './session-convocation-panel';

const EDITOR = [
  { code: 'sesion.ver', scope: 'GLOBAL' as const },
  { code: 'sesion.editar', scope: 'GLOBAL' as const },
];
const VIEWER = [{ code: 'sesion.ver', scope: 'GLOBAL' as const }];

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function mockOverview(overview = makeConvocationOverview()) {
  server.use(http.get('*/sessions/sess-1/convocations', () => HttpResponse.json(overview)));
}

function convokedOverview(overrides: Parameters<typeof makeConvocationOverview>[0] = {}) {
  return makeConvocationOverview({
    status: 'CONVOKED',
    canConvoke: false,
    convokeBlockReason: 'ALREADY_CONVOKED',
    updateBlockReason: 'UNCHANGED',
    retryableCount: 1,
    latest: { ...makeConvocationDto(), createdByName: 'Lucía Prueba' },
    history: [
      {
        id: 'conv-1',
        kind: 'CONVOCATION',
        createdAt: '2026-12-02T15:00:00.000Z',
        createdBy: 'user-1',
        createdByName: 'Lucía Prueba',
        summary: { sent: 1, failed: 1, pending: 0, withoutEmail: 0 },
      },
    ],
    ...overrides,
  });
}

function renderPanel(permissions = EDITOR) {
  const onClose = vi.fn();
  // El contenido con permisos se monta tras cargar la consulta; con gcTime 0 la caché sembrada se pierde.
  server.use(http.get('*/me/permissions', () => HttpResponse.json({ permissions })));
  renderWithProviders(<SessionConvocationPanel session={SAMPLE_SESSION_DTO} onClose={onClose} />, {
    permissions,
  });
  return { onClose };
}

describe('SessionConvocationPanel (HU-083, T-083-26)', () => {
  it('offers to convoke a session that has not been convoked and reports the result', async () => {
    const user = userEvent.setup();
    mockOverview();
    server.use(
      http.post('*/sessions/sess-1/convocations', () =>
        HttpResponse.json(
          makeConvocationDto({ summary: { sent: 28, failed: 0, pending: 0, withoutEmail: 2 } }),
          { status: 201 },
        ),
      ),
    );
    renderPanel();

    expect(await screen.findByText('Sin convocar')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Convocar por correo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Convocar por correo' });
    await user.click(within(dialog).getByRole('button', { name: 'Enviar convocatoria' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Convocatoria enviada: 28 enviadas, 0 fallidas, 2 sin correo.',
    );
  });

  it.each([
    ['NO_LIST', 'La sesión no tiene una lista del Anexo 3 asignada.'],
    ['NO_RECIPIENTS_WITH_EMAIL', 'Ninguna persona de la lista tiene correo registrado.'],
    ['IN_THE_PAST', 'La fecha de la sesión ya pasó.'],
  ] as const)('blocks convoking with the reason %s (CA4)', async (reason, text) => {
    mockOverview(makeConvocationOverview({ canConvoke: false, convokeBlockReason: reason }));
    renderPanel();

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Convocar por correo' })).toBeDisabled();
  });

  it('shows the state of each person and the history with the author (CA7)', async () => {
    mockOverview(convokedOverview());
    renderPanel();

    expect(await screen.findByText('Convocada')).toBeInTheDocument();
    const people = within(screen.getByRole('region', { name: 'Estado por persona' }));
    expect(people.getByText('Ana Pérez')).toBeInTheDocument();
    expect(people.getByText('Enviada')).toBeInTheDocument();
    expect(people.getByText('Fallida')).toBeInTheDocument();
    expect(people.getByText('No se pudo entregar el correo.')).toBeInTheDocument();
    const history = within(screen.getByRole('region', { name: 'Historial de envíos' }));
    expect(history.getByText(/Lucía Prueba/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Convocar por correo' })).not.toBeInTheDocument();
  });

  it('warns about session changes and offers the update (CA6)', async () => {
    const user = userEvent.setup();
    mockOverview(
      convokedOverview({
        change: { changed: true, fields: ['startTime', 'meetingUrl'] },
        canUpdate: true,
        updateBlockReason: null,
        retryableCount: 0,
      }),
    );
    renderPanel();

    expect(
      await screen.findByText(
        'La sesión cambió desde la última convocatoria: la hora y el enlace de la reunión.',
      ),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Enviar actualización' }));
    expect(await screen.findByRole('dialog', { name: 'Enviar actualización' })).toBeVisible();
  });

  it('disables the update while a send is in progress', async () => {
    mockOverview(
      convokedOverview({
        change: { changed: true, fields: ['startTime'] },
        canUpdate: false,
        updateBlockReason: 'IN_PROGRESS',
        inProgress: true,
      }),
    );
    renderPanel();

    await screen.findByText('Convocada');
    expect(await screen.findByRole('button', { name: 'Enviar actualización' })).toBeDisabled();
    expect(screen.getAllByText(/Hay un envío en curso/).length).toBeGreaterThan(0);
  });

  it('retries only the failed sends and a double click sends one request', async () => {
    const user = userEvent.setup();
    let posts = 0;
    const gate = createGate();
    mockOverview(convokedOverview());
    server.use(
      http.post('*/sessions/sess-1/convocations/retry', async () => {
        posts += 1;
        await gate.promise;
        return HttpResponse.json(makeConvocationDto());
      }),
    );
    renderPanel();

    const retry = await screen.findByRole('button', { name: 'Reintentar envíos fallidos (1)' });
    await user.dblClick(retry);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Reintentando…' })).toBeDisabled(),
    );
    expect(posts).toBe(1);

    gate.release();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Reintentar envíos/ })).toBeEnabled(),
    );
    expect(posts).toBe(1);
  });

  it('hides every sending action without sesion.editar (CA8)', async () => {
    mockOverview(
      convokedOverview({
        change: { changed: true, fields: ['startTime'] },
        canUpdate: true,
        updateBlockReason: null,
      }),
    );
    renderPanel(VIEWER);

    expect(await screen.findByText('Convocada')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Enviar actualización' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Reintentar envíos/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Convocar por correo' })).not.toBeInTheDocument();
  });

  it('shows a readable error with a retry when the overview cannot be loaded', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get('*/sessions/sess-1/convocations', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ message: 'Error' }, { status: 500 })
          : HttpResponse.json(makeConvocationOverview());
      }),
    );
    renderPanel();

    expect(await screen.findByRole('alert')).toHaveTextContent(/problema del servidor/);
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Sin convocar')).toBeInTheDocument();
  });

  it('closes from the footer button', async () => {
    const user = userEvent.setup();
    mockOverview();
    const { onClose } = renderPanel();

    await screen.findByText('Sin convocar');
    await user.click(screen.getByRole('button', { name: 'Cerrar' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
