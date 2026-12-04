import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as blobDownload from '@/lib/blob-download';
import { server } from '@/test/msw/server';
import { renderWithProviders as renderWithBase } from '@/test/render';
import { MinutesDownloadPdfButton } from './minutes-download-pdf-button';

const WITH_DOWNLOAD = [{ code: 'documento.descargar', scope: 'GLOBAL' as const }];
const WITHOUT_DOWNLOAD = [{ code: 'acta.ver', scope: 'GLOBAL' as const }];

function renderButton(permissions = WITH_DOWNLOAD) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return renderWithBase(
    <MinutesDownloadPdfButton
      minutesId="min-1"
      minutesNumber="AM-EPIS-01/2026"
      templateVersionNumber={1}
    />,
    { permissions, queryClient },
  );
}

describe('MinutesDownloadPdfButton (HU-047, T-047-09)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides the button when the user lacks documento.descargar', () => {
    renderButton(WITHOUT_DOWNLOAD);

    expect(screen.queryByRole('button', { name: /Descargar PDF/i })).not.toBeInTheDocument();
  });

  it('downloads the pdf and disables the button while it is in flight', async () => {
    const user = userEvent.setup();
    const saveSpy = vi.spyOn(blobDownload, 'saveBlobFile').mockImplementation(() => {});
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/minutes/min-1/pdf', async () => {
        await gate;
        return new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="acta-am-epis-01-2026-v1.pdf"',
          },
        });
      }),
    );

    renderButton();

    const button = screen.getByRole('button', { name: 'Descargar PDF' });
    expect(button).toBeEnabled();

    const clickPromise = user.click(button);

    await waitFor(() => {
      const pendingButton = screen.getByRole('button', { name: 'Generando PDF…' });
      expect(pendingButton).toBeDisabled();
      expect(pendingButton).toHaveAttribute('aria-busy', 'true');
    });

    release();
    await clickPromise;

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
    });
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(saveSpy.mock.calls[0]?.[1]).toBe('acta-am-epis-01-2026-v1.pdf');
  });

  it('sends a single request when the button is clicked many times', async () => {
    const user = userEvent.setup();
    vi.spyOn(blobDownload, 'saveBlobFile').mockImplementation(() => {});
    let requests = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/minutes/min-1/pdf', async () => {
        requests += 1;
        await gate;
        return new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="acta-am-epis-01-2026-v1.pdf"',
          },
        });
      }),
    );

    renderButton();

    const button = screen.getByRole('button', { name: 'Descargar PDF' });
    const p1 = user.click(button);
    const p2 = user.click(button);

    await waitFor(() => expect(requests).toBe(1));
    release();
    await Promise.all([p1, p2]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
    });
    expect(requests).toBe(1);
  });

  it('shows an accessible error alert when the server responds with 409 or 500', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/minutes/min-1/pdf', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'Ya tienes una descarga oficial en curso.',
            },
          },
          { status: 409 },
        ),
      ),
    );

    renderButton();

    await user.click(screen.getByRole('button', { name: 'Descargar PDF' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Ya tienes una descarga oficial en curso.');

    server.use(
      http.get('*/minutes/min-1/pdf', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL_ERROR', message: 'Error interno' } },
          { status: 500 },
        ),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Descargar PDF' }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'No se pudo completar la operación por un problema del servidor.',
      );
    });
  });

  it('supports keyboard activation with Tab and Enter', async () => {
    const user = userEvent.setup();
    const saveSpy = vi.spyOn(blobDownload, 'saveBlobFile').mockImplementation(() => {});

    server.use(
      http.get(
        '*/minutes/min-1/pdf',
        () =>
          new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
            status: 200,
            headers: {
              'Content-Type': 'application/pdf',
              'Content-Disposition': 'attachment; filename="acta-am-epis-01-2026-v1.pdf"',
            },
          }),
      ),
    );

    renderButton();

    await user.tab();
    const button = screen.getByRole('button', { name: 'Descargar PDF' });
    expect(button).toHaveFocus();

    await user.keyboard('{Enter}');
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
  });
});
