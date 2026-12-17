import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import * as blobDownload from '@/lib/blob-download';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { MinutesDownloadActions } from './minutes-download-actions';

const DOWNLOAD_PERMS = [{ code: 'documento.descargar', scope: 'GLOBAL' as const }];

describe('MinutesDownloadActions (HU-096, T-096-31)', () => {
  it('shows only the system pdf for a draft and an in-review minutes', () => {
    const first = renderWithProviders(
      <MinutesDownloadActions
        minutesId="min-1"
        minutesNumber="AM-EPIS-01/2026"
        status="DRAFT"
        templateVersionNumber={1}
      />,
      { withRouter: false, permissions: DOWNLOAD_PERMS },
    );

    expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Descargar acta firmada/i }),
    ).not.toBeInTheDocument();
    first.unmount();

    renderWithProviders(
      <MinutesDownloadActions
        minutesId="min-1"
        minutesNumber="AM-EPIS-01/2026"
        status="IN_REVIEW"
        templateVersionNumber={1}
      />,
      { withRouter: false, permissions: DOWNLOAD_PERMS },
    );

    expect(screen.getByRole('button', { name: 'Descargar PDF' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Descargar acta firmada/i }),
    ).not.toBeInTheDocument();
  });

  it('shows both downloads for signed and voided minutes and explains the difference in one line', () => {
    const first = renderWithProviders(
      <MinutesDownloadActions
        minutesId="min-1"
        minutesNumber="AM-EPIS-01/2026"
        status="SIGNED"
        templateVersionNumber={1}
      />,
      { withRouter: false, permissions: DOWNLOAD_PERMS },
    );

    const signedBtn = screen.getByRole('button', {
      name: 'Descargar acta firmada (escaneada)',
    });
    const systemBtn = screen.getByRole('button', {
      name: 'Descargar PDF del sistema (datos congelados)',
    });
    expect(signedBtn).toBeInTheDocument();
    expect(systemBtn).toBeInTheDocument();
    expect(signedBtn).toHaveAccessibleDescription(/archivo que se subió al firmar/i);
    expect(systemBtn).toHaveAccessibleDescription(/datos congelados al enviar a revisión/i);
    first.unmount();

    renderWithProviders(
      <MinutesDownloadActions
        minutesId="min-2"
        minutesNumber="AM-EPIS-02/2026"
        status="VOIDED"
        templateVersionNumber={1}
      />,
      { withRouter: false, permissions: DOWNLOAD_PERMS },
    );

    expect(
      screen.getByRole('button', { name: 'Descargar acta firmada (escaneada)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Descargar PDF del sistema (datos congelados)' }),
    ).toBeInTheDocument();
  });

  it('hides both without documento.descargar', () => {
    renderWithProviders(
      <MinutesDownloadActions minutesId="min-1" minutesNumber="AM-EPIS-01/2026" status="SIGNED" />,
      { withRouter: false, permissions: [{ code: 'acta.ver', scope: 'GLOBAL' }] },
    );

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the error alert on 502 and 503', async () => {
    const user = userEvent.setup({ delay: null });
    let status = 502;
    server.use(
      http.get('*/minutes/min-1/signed-pdf', () =>
        HttpResponse.json(
          {
            error: {
              code: 'INTERNAL_ERROR',
              message:
                status === 502
                  ? 'El archivo del acta firmada no superó la verificación de integridad.'
                  : 'No se pudo recuperar el archivo del acta firmada desde el almacenamiento.',
            },
          },
          { status },
        ),
      ),
    );

    renderWithProviders(
      <MinutesDownloadActions minutesId="min-1" minutesNumber="AM-EPIS-01/2026" status="SIGNED" />,
      { withRouter: false, permissions: DOWNLOAD_PERMS },
    );

    await user.click(screen.getByRole('button', { name: 'Descargar acta firmada (escaneada)' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/integridad/i);

    status = 503;
    await user.click(screen.getByRole('button', { name: 'Descargar acta firmada (escaneada)' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/almacenamiento/i));
  });

  it('disables a button while its request is in flight', async () => {
    const user = userEvent.setup({ delay: null });
    const saveSpy = vi.spyOn(blobDownload, 'saveBlobFile').mockImplementation(() => {});
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/minutes/min-1/signed-pdf', async () => {
        await gate;
        return new HttpResponse(Buffer.from('%PDF-1.4\n'), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="acta-am-epis-01-2026-firmada.pdf"',
          },
        });
      }),
    );

    renderWithProviders(
      <MinutesDownloadActions minutesId="min-1" minutesNumber="AM-EPIS-01/2026" status="SIGNED" />,
      { withRouter: false, permissions: DOWNLOAD_PERMS },
    );

    const button = screen.getByRole('button', { name: 'Descargar acta firmada (escaneada)' });
    await user.click(button);

    await waitFor(() => expect(button).toBeDisabled());
    expect(button).toHaveAttribute('aria-busy', 'true');

    release();
    await waitFor(() => expect(button).toBeEnabled());
    expect(saveSpy).toHaveBeenCalledWith(expect.any(Blob), 'acta-am-epis-01-2026-firmada.pdf');
    saveSpy.mockRestore();
  });
});
