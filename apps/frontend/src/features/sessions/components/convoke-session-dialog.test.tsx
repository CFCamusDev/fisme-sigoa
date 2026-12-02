import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { makeConvocationDto, makeConvocationOverview } from '../test/sessions-fixtures';
import { ConvokeSessionDialog } from './convoke-session-dialog';

const PERMISSIONS = [
  { code: 'sesion.ver', scope: 'GLOBAL' as const },
  { code: 'sesion.editar', scope: 'GLOBAL' as const },
];

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function renderDialog(overrides: Partial<React.ComponentProps<typeof ConvokeSessionDialog>> = {}) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    sessionId: 'sess-1',
    kind: 'CONVOCATION' as const,
    overview: makeConvocationOverview({
      eligibility: {
        withEmailCount: 28,
        withoutEmail: [
          { listMemberId: 'mem-8', fullName: 'Carla Ruiz' },
          { listMemberId: 'mem-9', fullName: 'Pedro Soto' },
        ],
      },
    }),
    onConvoked: vi.fn(),
    ...overrides,
  };
  renderWithProviders(<ConvokeSessionDialog {...props} />, { permissions: PERMISSIONS });
  return props;
}

describe('ConvokeSessionDialog (HU-083, T-083-26)', () => {
  it('summarizes the recipients and names the people without email (CA1)', async () => {
    renderDialog();

    expect(
      await screen.findByText(/Se enviará un correo individual a 28 personas de la lista/),
    ).toBeInTheDocument();
    expect(screen.getByText(/2 personas no tienen correo registrado/)).toBeInTheDocument();
    expect(screen.getByText('Carla Ruiz')).toBeInTheDocument();
    expect(screen.getByText('Pedro Soto')).toBeInTheDocument();
  });

  it('moves focus to the title on open and closes with Escape', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog();

    const title = await screen.findByRole('heading', { name: 'Convocar por correo' });
    await waitFor(() => expect(title).toHaveFocus());
    await user.keyboard('{Escape}');

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('shows no link for an in-person session', async () => {
    renderDialog({
      overview: makeConvocationOverview({
        preview: {
          sessionDate: '2099-12-10',
          startTime: '10:00',
          modality: 'IN_PERSON',
          meetingUrl: null,
        },
      }),
    });

    expect(await screen.findByText('Presencial')).toBeInTheDocument();
    expect(screen.queryByText('Enlace')).not.toBeInTheDocument();
    expect(screen.queryByText(/enlace de grabación/i)).not.toBeInTheDocument();
  });

  it('shows the meeting link and the recording note for a hybrid session', async () => {
    renderDialog({
      overview: makeConvocationOverview({
        preview: {
          sessionDate: '2099-12-10',
          startTime: '10:00',
          modality: 'HYBRID',
          meetingUrl: 'https://meet.example.com/room',
        },
      }),
    });

    expect(await screen.findByText('Híbrida')).toBeInTheDocument();
    expect(screen.getByText('https://meet.example.com/room')).toBeInTheDocument();
    expect(screen.getByText(/enlace de grabación nunca se incluye/i)).toBeInTheDocument();
  });

  it('counts the optional message up to 500 characters', async () => {
    const user = userEvent.setup();
    renderDialog();

    const textarea = await screen.findByLabelText('Mensaje adicional (opcional)');
    expect(textarea).toHaveAttribute('maxlength', '500');
    expect(screen.getByText('0/500')).toBeInTheDocument();

    await user.type(textarea, 'Sala 2');
    expect(screen.getByText('6/500')).toBeInTheDocument();
  });

  it('sends the kind and the trimmed message, then reports the result', async () => {
    const user = userEvent.setup();
    let body: unknown;
    server.use(
      http.post('*/sessions/sess-1/convocations', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeConvocationDto(), { status: 201 });
      }),
    );
    const { onConvoked } = renderDialog();

    await user.type(await screen.findByLabelText('Mensaje adicional (opcional)'), '  Sala 2  ');
    await user.click(screen.getByRole('button', { name: 'Enviar convocatoria' }));

    await waitFor(() => expect(onConvoked).toHaveBeenCalledTimes(1));
    expect(body).toEqual({ kind: 'CONVOCATION', message: 'Sala 2' });
  });

  it('sends a null message when it is left empty and labels the update variant', async () => {
    const user = userEvent.setup();
    let body: unknown;
    server.use(
      http.post('*/sessions/sess-1/convocations', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(makeConvocationDto({ kind: 'UPDATE' }), { status: 201 });
      }),
    );
    const { onConvoked } = renderDialog({ kind: 'UPDATE' });

    expect(await screen.findByRole('heading', { name: 'Enviar actualización' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Enviar actualización' }));

    await waitFor(() => expect(onConvoked).toHaveBeenCalledTimes(1));
    expect(body).toEqual({ kind: 'UPDATE', message: null });
  });

  it('a double click sends one request and keeps the button disabled while pending', async () => {
    const user = userEvent.setup();
    let posts = 0;
    const gate = createGate();
    server.use(
      http.post('*/sessions/sess-1/convocations', async () => {
        posts += 1;
        await gate.promise;
        return HttpResponse.json(makeConvocationDto(), { status: 201 });
      }),
    );
    const { onConvoked } = renderDialog();

    const submit = await screen.findByRole('button', { name: 'Enviar convocatoria' });
    await user.dblClick(submit);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviando…' })).toBeDisabled());
    expect(posts).toBe(1);

    gate.release();
    await waitFor(() => expect(onConvoked).toHaveBeenCalledTimes(1));
    expect(posts).toBe(1);
  });

  it('shows the server message in Spanish on a 409 and lets the user retry', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('*/sessions/sess-1/convocations', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'La sesión ya fue convocada.' } },
          { status: 409 },
        ),
      ),
    );
    const { onConvoked } = renderDialog();

    await user.click(await screen.findByRole('button', { name: 'Enviar convocatoria' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('La sesión ya fue convocada.');
    expect(onConvoked).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Enviar convocatoria' })).toBeEnabled(),
    );
  });

  it('shows a permission message on a 403', async () => {
    const user = userEvent.setup();
    server.use(
      http.post('*/sessions/sess-1/convocations', () =>
        HttpResponse.json({ message: 'Forbidden' }, { status: 403 }),
      ),
    );
    renderDialog();

    await user.click(await screen.findByRole('button', { name: 'Enviar convocatoria' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No tienes permiso para convocar a esta sesión.',
    );
  });
});
