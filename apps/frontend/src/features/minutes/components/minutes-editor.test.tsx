import { StrictMode } from 'react';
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

function renderPage(permissions: typeof CAN_EDIT, options: { strict?: boolean } = {}) {
  // Sin recolección: los permisos sembrados deben seguir en caché cuando monta la ruta.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const page = <MinutesPage sessionId="sess-1" />;
  return renderWithBase(options.strict ? <StrictMode>{page}</StrictMode> : page, {
    permissions,
    queryClient,
  });
}

function serveMinutes(minutes = makeMinutes()) {
  server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(minutes)));
}

async function openEditor(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Editar acta' }));
  return await screen.findByRole('button', { name: 'Guardar cambios' });
}

describe('MinutesEditor (HU-043, T-043-11, RF-043, RNF-036)', () => {
  it('offers the editor only for a draft and with acta.editar', async () => {
    serveMinutes();
    const { unmount } = renderPage(CAN_VIEW_ONLY);
    await screen.findByText('Acta N.° AM-EPIS-01/2026');
    expect(screen.queryByRole('button', { name: 'Editar acta' })).not.toBeInTheDocument();
    unmount();

    serveMinutes(makeMinutes({ status: 'IN_REVIEW', contributionTargets: [] }));
    renderPage(CAN_EDIT);
    await screen.findByText('Acta N.° AM-EPIS-01/2026');
    expect(screen.queryByRole('button', { name: 'Editar acta' })).not.toBeInTheDocument();
  }, 5_000);

  it('keeps results, attendees and general information read-only while editing (CA2)', async () => {
    const user = userEvent.setup();
    serveMinutes();
    renderPage(CAN_EDIT);

    await openEditor(user);

    const results = screen.getByRole('region', { name: 'Resultados de las encuestas' });
    expect(within(results).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(results).getByText(/no se editan a mano/)).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Asistentes' })).queryAllByRole('textbox'),
    ).toHaveLength(0);
    expect(
      within(screen.getByRole('region', { name: 'Información general' })).queryAllByRole('textbox'),
    ).toHaveLength(0);
  }, 5_000);

  it('saves the edited agenda and the OE/AG contributions and returns to the view (CA1)', async () => {
    const user = userEvent.setup();
    const minutes = makeMinutes();
    serveMinutes(minutes);
    let received: unknown;
    server.use(
      http.patch('*/minutes/min-1', async ({ request }) => {
        received = await request.json();
        return HttpResponse.json(
          makeMinutes({
            updatedAt: '2026-12-12T09:00:00.000Z',
            content: {
              ...minutes.content,
              agenda: [{ number: 1, item: 'Punto editado' }],
            },
          }),
        );
      }),
    );
    renderPage(CAN_EDIT);
    await openEditor(user);

    const first = screen.getByRole('textbox', { name: 'Punto 1 de la agenda' });
    await user.clear(first);
    await user.type(first, 'Punto editado');
    await user.click(screen.getByRole('button', { name: 'Quitar el punto 2' }));
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Agregar aporte sobre un OE o AG' }),
      'OE:OEP1',
    );
    await user.click(screen.getByRole('button', { name: 'Agregar aporte' }));
    await user.type(screen.getByRole('textbox', { name: /OEP1/ }), 'Aporte nuevo');
    await user.type(screen.getByRole('textbox', { name: /¿Qué mejorarías\?/ }), ' (revisado)');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    const edit = await screen.findByRole('button', { name: 'Editar acta' });
    expect(received).toEqual({
      expectedUpdatedAt: minutes.updatedAt,
      agenda: ['Punto editado'],
      contributions: [
        { id: 'c-1', text: '1. Más prácticas (revisado)' },
        { kind: 'OE', code: 'OEP1', text: 'Aporte nuevo' },
      ],
    });
    const agenda = screen.getByRole('region', { name: 'Agenda' });
    expect(within(agenda).getByText('Punto editado')).toBeInTheDocument();
    await waitFor(() => expect(edit).toHaveFocus());
  }, 10_000);

  it('does not offer a target that already has a contribution', async () => {
    const user = userEvent.setup();
    serveMinutes();
    renderPage(CAN_EDIT);
    await openEditor(user);
    const select = screen.getByRole('combobox', { name: 'Agregar aporte sobre un OE o AG' });
    expect(within(select).getAllByRole('option')).toHaveLength(3);

    await user.selectOptions(select, 'AG:AG-C01');
    await user.click(screen.getByRole('button', { name: 'Agregar aporte' }));

    expect(
      within(screen.getByRole('combobox', { name: 'Agregar aporte sobre un OE o AG' })).queryByRole(
        'option',
        { name: /AG-C01/ },
      ),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Quitar el aporte AG-C01/ })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Quitar el aporte ¿Qué mejorarías/ }),
    ).not.toBeInTheDocument();
  }, 5_000);

  it('reports a blank agenda point without sending a request', async () => {
    const user = userEvent.setup();
    serveMinutes();
    let requests = 0;
    server.use(
      http.patch('*/minutes/min-1', () => {
        requests += 1;
        return HttpResponse.json(makeMinutes());
      }),
    );
    renderPage(CAN_EDIT);
    await openEditor(user);

    await user.clear(screen.getByRole('textbox', { name: 'Punto 1 de la agenda' }));
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cada punto de la agenda debe tener texto',
    );
    expect(requests).toBe(0);
  }, 5_000);

  it('cancels without sending anything', async () => {
    const user = userEvent.setup();
    serveMinutes();
    let requests = 0;
    server.use(
      http.patch('*/minutes/min-1', () => {
        requests += 1;
        return HttpResponse.json(makeMinutes());
      }),
    );
    renderPage(CAN_EDIT);
    await openEditor(user);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(await screen.findByRole('button', { name: 'Editar acta' })).toBeInTheDocument();
    expect(requests).toBe(0);
  }, 5_000);

  it('shows the server message on a stale save, keeps what was typed and re-enables the button', async () => {
    const user = userEvent.setup();
    serveMinutes();
    server.use(
      http.patch('*/minutes/min-1', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message:
                'El acta cambió desde que la abriste. Revisa los cambios y vuelve a guardar.',
            },
          },
          { status: 409 },
        ),
      ),
    );
    renderPage(CAN_EDIT);
    await openEditor(user);
    const first = screen.getByRole('textbox', { name: 'Punto 1 de la agenda' });
    await user.clear(first);
    await user.type(first, 'Mi cambio');

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El acta cambió desde que la abriste',
    );
    const save = screen.getByRole('button', { name: 'Guardar cambios' });
    await waitFor(() => expect(save).toBeEnabled());
    expect(screen.getByRole('textbox', { name: 'Punto 1 de la agenda' })).toHaveValue('Mi cambio');
  }, 10_000);

  it('shows the permission message on 403', async () => {
    const user = userEvent.setup();
    serveMinutes();
    server.use(
      http.patch('*/minutes/min-1', () =>
        HttpResponse.json(
          { error: { code: 'FORBIDDEN', message: 'Sin permiso.' } },
          { status: 403 },
        ),
      ),
    );
    renderPage(CAN_EDIT);
    await openEditor(user);

    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No tienes permiso para consultar, generar o editar actas.',
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled(),
    );
  }, 5_000);

  it('sends a single request on a double click and disables the button while in flight (StrictMode)', async () => {
    const user = userEvent.setup();
    serveMinutes();
    let requests = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('*/minutes/min-1', async () => {
        requests += 1;
        await gate;
        return HttpResponse.json(makeMinutes({ updatedAt: '2026-12-12T09:00:00.000Z' }));
      }),
    );
    renderPage(CAN_EDIT, { strict: true });
    await openEditor(user);

    await user.dblClick(screen.getByRole('button', { name: 'Guardar cambios' }));

    const busy = await screen.findByRole('button', { name: 'Guardando…' });
    expect(busy).toBeDisabled();
    await waitFor(() => expect(requests).toBe(1));
    release();
    expect(await screen.findByRole('button', { name: 'Editar acta' })).toBeInTheDocument();
    expect(requests).toBe(1);
  }, 10_000);

  it('moves and removes agenda points with accessible buttons', async () => {
    const user = userEvent.setup();
    serveMinutes();
    renderPage(CAN_EDIT);
    await openEditor(user);

    expect(screen.getByRole('button', { name: 'Subir el punto 1' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Bajar el punto 1' }));
    const inputs = screen.getAllByRole('textbox', { name: /de la agenda/ });
    expect(inputs[0]).toHaveValue('Resultados de la encuesta: Encuesta de OE');
    await user.click(screen.getByRole('button', { name: 'Quitar el punto 2' }));
    expect(screen.getAllByRole('textbox', { name: /de la agenda/ })).toHaveLength(1);
  }, 5_000);
});
