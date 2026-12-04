import { StrictMode } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders as renderWithBase } from '@/test/render';
import { makeMinutes } from '../test/minutes-fixtures';
import { MinutesPage } from './minutes-page';

const CAN_SIGN = [
  { code: 'acta.ver', scope: 'GLOBAL' as const },
  { code: 'acta.editar', scope: 'GLOBAL' as const },
  { code: 'acta.enviar_revision', scope: 'GLOBAL' as const },
  { code: 'acta.firmar', scope: 'GLOBAL' as const },
];
const CANNOT_SIGN = CAN_SIGN.filter((permission) => permission.code !== 'acta.firmar');

const SHA256 = 'ab12'.repeat(16);
const SIGNATURE = {
  signedAt: '2026-12-14T16:45:00.000Z',
  signedById: 'user-pres',
  sha256: SHA256,
  sizeBytes: 2048,
};

const IN_REVIEW = makeMinutes({
  status: 'IN_REVIEW',
  reviewSnapshot: {
    frozenAt: '2026-12-12T09:00:00.000Z',
    signers: [{ fullName: 'Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
    evidences: [],
    omittedEvidenceCount: 0,
  },
});

function pdf(name = 'acta-firmada.pdf'): File {
  return new File(['%PDF-1.4\n% acta firmada\n'], name, { type: 'application/pdf' });
}

function renderPage(permissions: { code: string; scope: 'GLOBAL' }[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return renderWithBase(
    <StrictMode>
      <MinutesPage sessionId="sess-1" />
    </StrictMode>,
    { permissions, queryClient },
  );
}

async function chooseAndConfirm(user: ReturnType<typeof userEvent.setup>, file: File) {
  await user.upload(await screen.findByLabelText('PDF del acta firmada'), file);
  await user.click(screen.getByRole('button', { name: 'Firmar acta' }));
}

describe('MinutesSignPanel (HU-045, T-045-11, RF-045, RNF-036)', () => {
  it('uploads the signed pdf and shows the signature with its hash', async () => {
    const user = userEvent.setup();
    const signed = makeMinutes({ status: 'SIGNED', signature: SIGNATURE });
    let requests = 0;
    let contentType: string | null = null;
    let expectedUpdatedAt: string | null = null;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let current = IN_REVIEW;
    server.use(
      http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(current)),
      http.post('*/minutes/min-1/sign', async ({ request }) => {
        requests += 1;
        contentType = request.headers.get('content-type');
        expectedUpdatedAt = new URL(request.url).searchParams.get('expectedUpdatedAt');
        await gate;
        current = signed;
        return HttpResponse.json(signed, { status: 201 });
      }),
    );

    renderPage(CAN_SIGN);
    await chooseAndConfirm(user, pdf());
    const dialog = await screen.findByRole('dialog', { name: 'Confirmar la firma del acta' });
    expect(within(dialog).getByText(/no podrá modificarse/)).toBeInTheDocument();

    const confirm = within(dialog).getByRole('button', { name: 'Confirmar firma' });
    await user.click(confirm);
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Firmando…' })).toBeDisabled(),
    );
    release();

    expect(await screen.findByRole('heading', { name: 'Acta firmada' })).toBeInTheDocument();
    expect(screen.getByText(SHA256)).toBeInTheDocument();
    expect(screen.getByText('2 KB')).toBeInTheDocument();
    expect(screen.getByText('Firmada')).toBeInTheDocument();
    expect(requests).toBe(1);
    expect(contentType).toBe('application/pdf');
    expect(expectedUpdatedAt).toBe(IN_REVIEW.updatedAt);
    expect(screen.queryByRole('button', { name: 'Firmar acta' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Devolver a Borrador' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar acta' })).not.toBeInTheDocument();
  });

  it('keeps the sign button disabled until a file is chosen and rejects files that are not pdf', async () => {
    const user = userEvent.setup({ applyAccept: false });
    let requests = 0;
    server.use(
      http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(IN_REVIEW)),
      http.post('*/minutes/min-1/sign', () => {
        requests += 1;
        return HttpResponse.json(makeMinutes({ status: 'SIGNED', signature: SIGNATURE }));
      }),
    );

    renderPage(CAN_SIGN);
    const signButton = await screen.findByRole('button', { name: 'Firmar acta' });
    expect(signButton).toBeDisabled();

    const input = screen.getByLabelText('PDF del acta firmada');
    await user.upload(input, new File(['texto'], 'acta.txt', { type: 'text/plain' }));

    expect(await screen.findByText('El archivo debe ser un PDF (.pdf).')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await user.click(screen.getByRole('button', { name: 'Firmar acta' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests).toBe(0);
  });

  it('cancels the confirmation without sending anything', async () => {
    const user = userEvent.setup();
    let requests = 0;
    server.use(
      http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(IN_REVIEW)),
      http.post('*/minutes/min-1/sign', () => {
        requests += 1;
        return HttpResponse.json(makeMinutes({ status: 'SIGNED', signature: SIGNATURE }));
      }),
    );

    renderPage(CAN_SIGN);
    await chooseAndConfirm(user, pdf());
    await user.click(await screen.findByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests).toBe(0);
    expect(screen.getByRole('button', { name: 'Firmar acta' })).toBeEnabled();
  });

  it('shows the conflict message on 409 and lets the user try again', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(IN_REVIEW)),
      http.post('*/minutes/min-1/sign', () =>
        HttpResponse.json({ error: { code: 'CONFLICT' } }, { status: 409 }),
      ),
    );

    renderPage(CAN_SIGN);
    await chooseAndConfirm(user, pdf());
    await user.click(await screen.findByRole('button', { name: 'Confirmar firma' }));

    expect(
      await screen.findByText('El acta cambió; revisa su estado y vuelve a intentarlo.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Firmar acta' })).toBeEnabled());
  });

  it('shows the permission message on 403', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(IN_REVIEW)),
      http.post('*/minutes/min-1/sign', () =>
        HttpResponse.json({ error: { code: 'FORBIDDEN' } }, { status: 403 }),
      ),
    );

    renderPage(CAN_SIGN);
    await chooseAndConfirm(user, pdf());
    await user.click(await screen.findByRole('button', { name: 'Confirmar firma' }));

    expect(await screen.findByText('No tienes permiso para firmar actas.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Firmar acta' })).toBeEnabled());
  });

  it('hides the panel without acta.firmar and outside the in review status', async () => {
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(IN_REVIEW)));
    const first = renderPage(CANNOT_SIGN);
    await screen.findByText('Acta N.° AM-EPIS-01/2026');
    expect(screen.queryByRole('heading', { name: 'Firmar acta' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Devolver a Borrador' })).toBeInTheDocument();
    first.unmount();

    server.use(
      http.get('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(makeMinutes({ status: 'DRAFT' })),
      ),
    );
    renderPage(CAN_SIGN);
    await screen.findByRole('button', { name: 'Enviar a revisión' });
    expect(screen.queryByRole('heading', { name: 'Firmar acta' })).not.toBeInTheDocument();
  });

  it('offers no actions on signed minutes', async () => {
    server.use(
      http.get('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(makeMinutes({ status: 'SIGNED', signature: SIGNATURE })),
      ),
    );

    renderPage(CAN_SIGN);

    expect(await screen.findByRole('heading', { name: 'Acta firmada' })).toBeInTheDocument();
    for (const name of ['Editar acta', 'Enviar a revisión', 'Devolver a Borrador', 'Firmar acta']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('reaches the file field and the sign button with the keyboard', async () => {
    const user = userEvent.setup();
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(IN_REVIEW)));

    renderPage(CAN_SIGN);
    const input = await screen.findByLabelText('PDF del acta firmada');
    input.focus();
    expect(input).toHaveFocus();
    await user.upload(input, pdf());

    const signButton = screen.getByRole('button', { name: 'Firmar acta' });
    signButton.focus();
    await user.keyboard('{Enter}');

    expect(
      await screen.findByRole('dialog', { name: 'Confirmar la firma del acta' }),
    ).toBeVisible();
  });
});
