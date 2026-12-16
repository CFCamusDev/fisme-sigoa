import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BackupDto, BackupPageDto } from '@sigoa/shared';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as blobDownload from '@/lib/blob-download';
import { getContrastRatio, loadIndexCssTokens, parseHex } from '@/test/contrast';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { BackupsPage } from './backups-page';

let saveBlobFile: ReturnType<typeof vi.spyOn>;

const ADMIN = [
  { code: 'backup.ejecutar', scope: 'GLOBAL' },
  { code: 'backup.descargar', scope: 'GLOBAL' },
] as const;
const DOWNLOADER_ONLY = [{ code: 'backup.descargar', scope: 'GLOBAL' }] as const;

function backup(overrides: Partial<BackupDto> = {}): BackupDto {
  return {
    id: 'b-1',
    type: 'MANUAL',
    status: 'COMPLETED',
    fileName: 'sigoa-manual-20261201-020000-b-1.sql.gz',
    sizeBytes: 5242880,
    sha256: 'a'.repeat(64),
    startedAt: '2026-12-01T02:00:00.000Z',
    completedAt: '2026-12-01T02:01:00.000Z',
    requestedByName: 'Alba Prueba',
    failureReason: null,
    fileAvailable: true,
    ...overrides,
  };
}

const inProgress = (overrides: Partial<BackupDto> = {}) =>
  backup({
    id: 'b-run',
    status: 'IN_PROGRESS',
    sizeBytes: null,
    sha256: null,
    completedAt: null,
    fileAvailable: false,
    ...overrides,
  });

function page(items: BackupDto[], total = items.length, pageNumber = 1): BackupPageDto {
  return { items, page: pageNumber, pageSize: 20, total };
}

/** Promesa controlada: retiene una respuesta hasta `release()` (nunca `delay(N)`). */
function createGate() {
  let release: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { opened, release };
}

beforeEach(() => {
  saveBlobFile = vi.spyOn(blobDownload, 'saveBlobFile').mockImplementation(() => {});
});

afterEach(() => {
  saveBlobFile.mockRestore();
});

describe('BackupsPage (HU-072, T-072-22)', () => {
  it('shows the loading, empty and error states', async () => {
    const gate = createGate();
    server.use(
      http.get('*/backups', async () => {
        await gate.opened;
        return HttpResponse.json(page([]));
      }),
    );
    renderWithProviders(<BackupsPage />, { permissions: ADMIN, withRouter: false });

    expect((await screen.findAllByText('Cargando backups...')).length).toBeGreaterThan(0);
    gate.release();
    expect(await screen.findByText('Aún no hay backups')).toBeInTheDocument();
  });

  it('shows an error state with retry when the history fails', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get('*/backups', () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(
              { error: { code: 'INTERNAL_ERROR', message: 'Fallo interno.' } },
              { status: 500 },
            )
          : HttpResponse.json(page([backup()]));
      }),
    );
    renderWithProviders(<BackupsPage />, { permissions: ADMIN });

    expect(await screen.findByText('No se pudieron cargar los backups')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('lists the history with status, type, size and requester (CA1)', async () => {
    server.use(
      http.get('*/backups', () =>
        HttpResponse.json(
          page([
            backup({ id: 'b-auto', type: 'AUTOMATIC', requestedByName: null }),
            backup({
              id: 'b-fail',
              status: 'FAILED',
              sizeBytes: null,
              sha256: null,
              failureReason: 'TIMEOUT',
              fileAvailable: false,
            }),
            inProgress(),
          ]),
        ),
      ),
    );
    renderWithProviders(<BackupsPage pollIntervalMs={60_000} />, { permissions: ADMIN });

    const table = await screen.findByRole('table', { name: 'Historial de backups' });
    expect(within(table).getByText('Automático')).toBeInTheDocument();
    expect(within(table).getByText('Sistema')).toBeInTheDocument();
    expect(within(table).getAllByText('Manual')).toHaveLength(2);
    expect(within(table).getByText('5 MB')).toBeInTheDocument();
    expect(within(table).getByText('Completado')).toBeInTheDocument();
    expect(within(table).getByText('En curso')).toBeInTheDocument();
    expect(within(table).getByText('Fallida')).toBeInTheDocument();
    expect(
      within(table).getByText(
        'El respaldo superó el tiempo máximo permitido. Aumenta BACKUP_TIMEOUT_SECONDS si la base creció.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Hay un backup en curso');
  });

  it('downloads a completed backup and explains an unavailable file (CA2)', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/backups', () =>
        HttpResponse.json(
          page([backup({ id: 'b-ok' }), backup({ id: 'b-gone', fileAvailable: false })]),
        ),
      ),
      http.get(
        '*/backups/b-ok/descarga',
        () =>
          new HttpResponse(new TextEncoder().encode('gzip'), {
            status: 200,
            headers: {
              'Content-Type': 'application/gzip',
              'Content-Disposition': 'attachment; filename="sigoa-manual-b-ok.sql.gz"',
            },
          }),
      ),
    );
    renderWithProviders(<BackupsPage />, { permissions: DOWNLOADER_ONLY });

    await screen.findByRole('table');
    expect(screen.getByText('Archivo no disponible')).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: /^Descargar el backup del/ });
    expect(buttons).toHaveLength(1);

    await user.click(buttons[0]!);

    await waitFor(() => expect(saveBlobFile).toHaveBeenCalledTimes(1));
    expect(saveBlobFile.mock.calls[0]?.[1]).toBe('sigoa-manual-b-ok.sql.gz');
    await waitFor(() => expect(buttons[0]).toBeEnabled());
  });

  it('offers to download the latest completed backup', async () => {
    const user = userEvent.setup();
    let downloaded = '';
    server.use(
      http.get('*/backups', () =>
        HttpResponse.json(
          page([inProgress(), backup({ id: 'b-latest' }), backup({ id: 'b-old' })]),
        ),
      ),
      http.get('*/backups/:id/descarga', ({ params }) => {
        downloaded = String(params.id);
        return new HttpResponse(new TextEncoder().encode('gzip'), {
          status: 200,
          headers: { 'Content-Disposition': 'attachment; filename="latest.sql.gz"' },
        });
      }),
    );
    renderWithProviders(<BackupsPage pollIntervalMs={60_000} />, { permissions: DOWNLOADER_ONLY });

    await user.click(await screen.findByRole('button', { name: 'Descargar el último backup' }));

    await waitFor(() => expect(saveBlobFile).toHaveBeenCalledTimes(1));
    expect(downloaded).toBe('b-latest');
  });

  it('hides the execute button without backup.ejecutar but keeps the history (CA3)', async () => {
    server.use(http.get('*/backups', () => HttpResponse.json(page([backup()]))));
    renderWithProviders(<BackupsPage />, { permissions: DOWNLOADER_ONLY });

    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ejecutar backup ahora/ })).not.toBeInTheDocument();
  });

  it('executes a backup with a single request and blocks the button while pending', async () => {
    const user = userEvent.setup();
    const gate = createGate();
    let posts = 0;
    let listed = page([backup()]);
    server.use(
      http.get('*/backups', () => HttpResponse.json(listed)),
      http.post('*/backups', async () => {
        posts += 1;
        await gate.opened;
        listed = page([inProgress(), backup()]);
        return HttpResponse.json(inProgress(), { status: 202 });
      }),
    );
    renderWithProviders(<BackupsPage pollIntervalMs={60_000} />, { permissions: ADMIN });

    const button = await screen.findByRole('button', { name: 'Ejecutar backup ahora' });
    await user.click(button);
    expect(await screen.findByRole('button', { name: 'Iniciando…' })).toBeDisabled();
    await user.dblClick(screen.getByRole('button', { name: 'Iniciando…' }));

    gate.release();
    expect(await screen.findByText('En curso')).toBeInTheDocument();
    expect(posts).toBe(1);
    expect(screen.getByRole('button', { name: 'Ejecutar backup ahora' })).toBeDisabled();
  });

  it('explains the 409 when a backup is already in progress', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/backups', () => HttpResponse.json(page([backup()]))),
      http.post('*/backups', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'Ya hay un backup en curso.' } },
          { status: 409 },
        ),
      ),
    );
    renderWithProviders(<BackupsPage />, { permissions: ADMIN });

    await user.click(await screen.findByRole('button', { name: 'Ejecutar backup ahora' }));

    expect(await screen.findByText(/Ya había un backup en curso/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Ejecutar backup ahora' })).toBeEnabled(),
    );
  });

  it('shows another error when starting the backup fails', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/backups', () => HttpResponse.json(page([backup()]))),
      http.post('*/backups', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL_ERROR', message: 'No se pudo iniciar.' } },
          { status: 500 },
        ),
      ),
    );
    renderWithProviders(<BackupsPage />, { permissions: ADMIN });

    await user.click(await screen.findByRole('button', { name: 'Ejecutar backup ahora' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo iniciar.');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Ejecutar backup ahora' })).toBeEnabled(),
    );
  });

  it('paginates the history', async () => {
    const user = userEvent.setup();
    const requested: string[] = [];
    server.use(
      http.get('*/backups', ({ request }) => {
        const pageNumber = Number(new URL(request.url).searchParams.get('page') ?? '1');
        requested.push(String(pageNumber));
        return HttpResponse.json(page([backup({ id: `b-${pageNumber}` })], 40, pageNumber));
      }),
    );
    renderWithProviders(<BackupsPage />, { permissions: ADMIN });

    await screen.findByText('Página 1 de 2');
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));

    expect(await screen.findByText('Página 2 de 2')).toBeInTheDocument();
    expect(requested).toContain('2');
    // Fuera de la primera página no se ofrece «el último backup».
    expect(
      screen.queryByRole('button', { name: 'Descargar el último backup' }),
    ).not.toBeInTheDocument();
  });
});

describe('Backups status badges contrast (HU-072, WCAG 2.1 AA)', () => {
  const tokens = loadIndexCssTokens();
  const pairs: Array<[string, string]> = [
    ['success', 'success-soft'],
    ['info', 'info-soft'],
    ['danger', 'danger-soft'],
    ['muted-foreground', 'card'],
    ['primary-foreground', 'primary'],
  ];

  it.each(pairs)('%s over %s keeps at least 4.5:1', (fg, bg) => {
    const fgHex = tokens[fg];
    const bgHex = tokens[bg];
    expect(fgHex, fg).toBeDefined();
    expect(bgHex, bg).toBeDefined();

    expect(getContrastRatio(parseHex(fgHex!), parseHex(bgHex!))).toBeGreaterThanOrEqual(4.5);
  });
});
