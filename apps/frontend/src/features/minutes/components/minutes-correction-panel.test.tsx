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

const CAN_CORRECT = [
  { code: 'acta.ver', scope: 'GLOBAL' as const },
  { code: 'acta.anular', scope: 'GLOBAL' as const },
];
const CANNOT_CORRECT = CAN_CORRECT.filter((permission) => permission.code !== 'acta.anular');

const SIGNATURE = {
  signedAt: '2026-12-14T16:45:00.000Z',
  signedById: 'user-pres',
  sha256: 'ab12'.repeat(16),
  sizeBytes: 2048,
};
const SIGNED = makeMinutes({ status: 'SIGNED', signature: SIGNATURE });
const CORRECTION = makeMinutes({
  id: 'min-2',
  number: 'AM-EPIS-02/2026',
  status: 'DRAFT',
  correctedMinutesId: 'min-1',
  correctionReason: 'Error en la fecha de la sesión',
});

function renderPage(
  permissions: { code: string; scope: 'GLOBAL' }[],
  props: { minutesId?: string } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return renderWithBase(
    <StrictMode>
      <MinutesPage sessionId="sess-1" {...props} />
    </StrictMode>,
    { permissions, queryClient },
  );
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Corregir acta' }));
  return await screen.findByRole('dialog', { name: 'Corregir acta firmada' });
}

describe('MinutesCorrectionPanel (HU-046, T-046-11, RF-046, RNF-036)', () => {
  it('asks for the reason and creates the correction', async () => {
    const user = userEvent.setup();
    let requests = 0;
    let body: unknown;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let current = SIGNED;
    server.use(
      http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(current)),
      http.post('*/minutes/min-1/correct', async ({ request }) => {
        requests += 1;
        body = await request.json();
        await gate;
        current = CORRECTION;
        return HttpResponse.json(CORRECTION, { status: 201 });
      }),
    );

    renderPage(CAN_CORRECT);
    const dialog = await openDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Crear acta de corrección' }));
    expect(
      await within(dialog).findByText('El motivo de la corrección es obligatorio'),
    ).toBeInTheDocument();
    expect(requests).toBe(0);

    await user.type(
      within(dialog).getByLabelText('Motivo de la corrección'),
      'Error en la fecha de la sesión',
    );
    expect(within(dialog).getByText('30 / 1000 caracteres')).toBeInTheDocument();
    const confirm = within(dialog).getByRole('button', { name: 'Crear acta de corrección' });
    await user.click(confirm);
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Creando…' })).toBeDisabled(),
    );
    expect(within(dialog).getByLabelText('Motivo de la corrección')).toBeDisabled();
    expect(requests).toBe(1);

    release();
    expect(await screen.findByText('Acta de corrección')).toBeInTheDocument();
    expect(body).toEqual({ reason: 'Error en la fecha de la sesión' });
    expect(screen.getByText(/Error en la fecha de la sesión/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el acta original' })).toHaveAttribute(
      'href',
      expect.stringContaining('acta=min-1'),
    );
    expect(screen.queryByRole('button', { name: 'Corregir acta' })).not.toBeInTheDocument();
    expect(screen.getByText('Acta N.° AM-EPIS-02/2026')).toBeInTheDocument();
    expect(requests).toBe(1);
  }, 5_000);

  it('shows the signed minutes with the correct action only for acta.anular', async () => {
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(SIGNED)));

    renderPage(CANNOT_CORRECT);

    expect(await screen.findByRole('heading', { name: 'Acta firmada' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Corregir acta' })).not.toBeInTheDocument();
  }, 5_000);

  it.each([
    ['DRAFT', makeMinutes({ status: 'DRAFT' })],
    ['IN_REVIEW', makeMinutes({ status: 'IN_REVIEW' })],
    [
      'SIGNED with a live correction',
      makeMinutes({ status: 'SIGNED', signature: SIGNATURE, replacedByMinutesId: 'min-2' }),
    ],
  ])(
    'does not offer to correct minutes in %s',
    async (_name, minutes) => {
      server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(minutes)));

      renderPage(CAN_CORRECT);

      expect(await screen.findByText(/Acta N\.°/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Corregir acta' })).not.toBeInTheDocument();
    },
    5_000,
  );

  it.each([
    [403, 'No tienes permiso para corregir actas.', 'FORBIDDEN', 'Sin permiso.'],
    [
      409,
      'El acta ya tiene un acta de corrección en curso.',
      'CONFLICT',
      'El acta ya tiene un acta de corrección en curso.',
    ],
    [404, 'El acta cambió; revisa su estado y vuelve a intentarlo.', 'NOT_FOUND', 'No existe.'],
  ])(
    'shows a readable message for %s and keeps the dialog open',
    async (status, message, code, serverMessage) => {
      const user = userEvent.setup();
      server.use(
        http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(SIGNED)),
        http.post('*/minutes/min-1/correct', () =>
          HttpResponse.json({ error: { code, message: serverMessage } }, { status }),
        ),
      );

      renderPage(CAN_CORRECT);
      const dialog = await openDialog(user);
      await user.type(within(dialog).getByLabelText('Motivo de la corrección'), 'Motivo');
      await user.click(within(dialog).getByRole('button', { name: 'Crear acta de corrección' }));

      expect(await within(dialog).findByText(message)).toBeInTheDocument();
      await waitFor(() =>
        expect(
          within(dialog).getByRole('button', { name: 'Crear acta de corrección' }),
        ).toBeEnabled(),
      );
      expect(screen.getByRole('dialog', { name: 'Corregir acta firmada' })).toBeInTheDocument();
    },
    5_000,
  );

  it('closes with Escape and returns the focus to the action button', async () => {
    const user = userEvent.setup();
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(SIGNED)));

    renderPage(CAN_CORRECT);
    await openDialog(user);
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Corregir acta' })).toHaveFocus(),
    );
  }, 5_000);

  it('shows the voided banner with a link to the correction', async () => {
    server.use(
      http.get('*/minutes/min-1', () =>
        HttpResponse.json(
          makeMinutes({ status: 'VOIDED', signature: SIGNATURE, replacedByMinutesId: 'min-2' }),
        ),
      ),
    );

    renderPage(CAN_CORRECT, { minutesId: 'min-1' });

    expect(
      await screen.findByText('Acta anulada, reemplazada por una corrección'),
    ).toBeInTheDocument();
    expect(screen.getByText('Anulado')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el acta de corrección' })).toHaveAttribute(
      'href',
      expect.stringContaining('acta=min-2'),
    );
    expect(screen.queryByRole('button', { name: 'Corregir acta' })).not.toBeInTheDocument();
  }, 5_000);

  it('announces a correction in progress on the signed original', async () => {
    server.use(
      http.get('*/minutes/min-1', () =>
        HttpResponse.json({ ...SIGNED, replacedByMinutesId: 'min-2' }),
      ),
    );

    renderPage(CAN_CORRECT, { minutesId: 'min-1' });

    expect(await screen.findByText('Hay un acta de corrección en curso')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el acta de corrección' })).toBeInTheDocument();
  }, 5_000);

  it('shows an error when the requested minutes belong to another session', async () => {
    server.use(
      http.get('*/minutes/min-9', () =>
        HttpResponse.json(makeMinutes({ id: 'min-9', sessionId: 'sess-2' })),
      ),
    );

    renderPage(CAN_CORRECT, { minutesId: 'min-9' });

    expect(await screen.findByText('No se pudo cargar el acta')).toBeInTheDocument();
    expect(screen.queryByText(/Acta N\.°/)).not.toBeInTheDocument();
  }, 5_000);
});
