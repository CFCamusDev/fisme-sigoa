import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AuditLogItemDto, AuditLogPageDto } from '@sigoa/shared';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { AuditPage } from './audit-page';

function buildItem(overrides: Partial<AuditLogItemDto> = {}): AuditLogItemDto {
  return {
    id: 'log-2',
    sequence: '2',
    occurredAt: '2026-12-10T15:00:00.000Z',
    actor: 'user-a',
    actorName: 'Alba Prueba',
    ip: '203.0.113.10',
    requestId: null,
    action: 'UPDATE',
    entity: 'Parameter',
    entityId: 'param-1',
    entityLabel: null,
    before: { value: 1 },
    after: { value: 2 },
    previousHash: 'p'.repeat(64),
    hash: 'h'.repeat(64),
    ...overrides,
  };
}

function buildPage(items: AuditLogItemDto[], total = items.length): AuditLogPageDto {
  return { items, page: 1, pageSize: 20, total };
}

const INTACT = {
  valid: true,
  checked: 120,
  verifiedAt: '2026-12-10T15:00:00.000Z',
  firstInvalid: null,
};

describe('AuditPage (HU-071, T-071-16)', () => {
  it('filters records and shows the before and after detail', async () => {
    const user = userEvent.setup();
    const searches: string[] = [];
    server.use(
      http.get('*/auditoria', ({ request }) => {
        const url = new URL(request.url);
        searches.push(url.search);
        return HttpResponse.json(buildPage([buildItem()]));
      }),
      http.get('*/auditoria/actores', () =>
        HttpResponse.json({
          items: [{ id: 'user-a', name: 'Alba Prueba' }],
        }),
      ),
    );

    renderWithProviders(<AuditPage />);

    expect(await screen.findByRole('table')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Usuario' }));
    await user.click(await screen.findByRole('option', { name: 'Alba Prueba' }));
    await user.selectOptions(screen.getByLabelText('Entidad'), 'Parameter');
    await user.selectOptions(screen.getByLabelText('Acción'), 'UPDATE');
    await user.type(screen.getByLabelText('Desde'), '2026-12-01');
    await user.type(screen.getByLabelText('Hasta'), '2026-12-10');
    await user.click(screen.getByRole('button', { name: 'Filtrar' }));

    await waitFor(() =>
      expect(searches.at(-1)).toBe(
        '?actor=user-a&entity=Parameter&action=UPDATE&from=2026-12-01&to=2026-12-10&page=1',
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Ver detalle del registro 2' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Antes')).toBeInTheDocument();
    expect(within(dialog).getByText('Después')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('"value": 1');
    expect(dialog).toHaveTextContent('"value": 2');
    expect(dialog).toHaveTextContent('203.0.113.10');
  });

  it('shows a loading state while the request is held and then the records', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/auditoria', async () => {
        await gate;
        return HttpResponse.json(buildPage([buildItem()]));
      }),
    );

    renderWithProviders(<AuditPage />);

    expect((await screen.findAllByText('Cargando auditoría...')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    release();
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows an empty state when there are no records', async () => {
    server.use(http.get('*/auditoria', () => HttpResponse.json(buildPage([]))));

    renderWithProviders(<AuditPage />);

    expect(await screen.findByText('Sin registros')).toBeInTheDocument();
  });

  it('shows the API error and retries', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get('*/auditoria', () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json(
            {
              error: { code: 'FORBIDDEN', message: 'No tienes permiso para realizar esta acción.' },
            },
            { status: 403 },
          );
        }
        return HttpResponse.json(buildPage([buildItem()]));
      }),
    );

    renderWithProviders(<AuditPage />);

    expect(
      await screen.findByText('No tienes permiso para realizar esta acción.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Reintentar/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('rejects an inverted date range without querying again', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get('*/auditoria', () => {
        calls += 1;
        return HttpResponse.json(buildPage([buildItem()]));
      }),
    );

    renderWithProviders(<AuditPage />);
    await screen.findByRole('table');
    await user.type(screen.getByLabelText('Desde'), '2026-12-10');
    await user.type(screen.getByLabelText('Hasta'), '2026-12-01');
    await user.click(screen.getByRole('button', { name: 'Filtrar' }));

    expect(
      await screen.findByText('La fecha final no puede ser anterior a la inicial'),
    ).toBeInTheDocument();
    expect(calls).toBe(1);
  });

  it('paginates through the records', async () => {
    const user = userEvent.setup();
    const pages: string[] = [];
    server.use(
      http.get('*/auditoria', ({ request }) => {
        const page = new URL(request.url).searchParams.get('page') ?? '1';
        pages.push(page);
        return HttpResponse.json({
          items: [buildItem({ id: `log-${page}`, sequence: page === '1' ? '40' : '20' })],
          page: Number(page),
          pageSize: 20,
          total: 40,
        });
      }),
    );

    renderWithProviders(<AuditPage />);

    expect(await screen.findByText('Página 1 de 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByText('Página 2 de 2')).toBeInTheDocument();
    expect(pages).toEqual(['1', '2']);
  });

  it('shows the intact chain result', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/auditoria', () => HttpResponse.json(buildPage([buildItem()]))),
      http.post('*/auditoria/verificar', () => HttpResponse.json(INTACT)),
    );

    renderWithProviders(<AuditPage />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Verificar integridad' }));

    expect(await screen.findByText('Cadena íntegra')).toBeInTheDocument();
    expect(screen.getByText(/120 registro\(s\) recorrido\(s\)/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Verificar integridad' })).toBeEnabled(),
    );
  });

  it('shows the first altered record and opens it', async () => {
    const user = userEvent.setup();
    const sequences: Array<string | null> = [];
    server.use(
      http.get('*/auditoria', ({ request }) => {
        const sequence = new URL(request.url).searchParams.get('sequence');
        sequences.push(sequence);
        return HttpResponse.json(
          sequence === '42'
            ? buildPage([buildItem({ id: 'log-42', sequence: '42', entity: 'Session' })])
            : buildPage([buildItem()]),
        );
      }),
      http.post('*/auditoria/verificar', () =>
        HttpResponse.json({
          valid: false,
          checked: 41,
          verifiedAt: '2026-12-10T15:00:00.000Z',
          firstInvalid: { sequence: '42', reason: 'HASH_MISMATCH' },
        }),
      ),
    );

    renderWithProviders(<AuditPage />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Verificar integridad' }));

    expect(await screen.findByText('Cadena alterada')).toBeInTheDocument();
    expect(screen.getByText(/Primer registro alterado: N\.º 42/)).toBeInTheDocument();
    expect(screen.getByText(/El contenido no coincide con su hash/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ver el registro 42' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Registro 42');
    expect(sequences).toContain('42');
    expect(screen.getByText(/Mostrando solo el registro 42/)).toBeInTheDocument();
  });

  it('disables the verify button while the verification is running', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let posts = 0;
    server.use(
      http.get('*/auditoria', () => HttpResponse.json(buildPage([buildItem()]))),
      http.post('*/auditoria/verificar', async () => {
        posts += 1;
        await gate;
        return HttpResponse.json(INTACT);
      }),
    );

    renderWithProviders(<AuditPage />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Verificar integridad' }));

    const running = await screen.findByRole('button', { name: 'Verificando...' });
    expect(running).toBeDisabled();
    await user.click(running);
    release();

    expect(await screen.findByText('Cadena íntegra')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Verificar integridad' })).toBeEnabled(),
    );
    expect(posts).toBe(1);
  });

  it('shows an error when the verification fails', async () => {
    const user = userEvent.setup();
    server.use(
      http.get('*/auditoria', () => HttpResponse.json(buildPage([buildItem()]))),
      http.post('*/auditoria/verificar', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor.' } },
          { status: 500 },
        ),
      ),
    );

    renderWithProviders(<AuditPage />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Verificar integridad' }));

    expect(await screen.findByText('Error interno del servidor.')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Verificar integridad' })).toBeEnabled(),
    );
  });

  describe('readable audit records (HU-096, T-096-19)', () => {
    it('shows Estado: En seguimiento → Cerrado for a plan closure', async () => {
      const user = userEvent.setup({ delay: null });
      server.use(
        http.get('*/auditoria', () =>
          HttpResponse.json(
            buildPage([
              buildItem({
                action: 'STATE_CHANGE',
                entity: 'ImprovementPlan',
                entityId: 'plan-1',
                entityLabel: '2027',
                before: { status: 'IN_FOLLOW_UP' },
                after: { status: 'CLOSED' },
              }),
            ]),
          ),
        ),
      );

      renderWithProviders(<AuditPage />);
      await user.click(await screen.findByRole('button', { name: 'Ver detalle del registro 2' }));

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('Estado')).toBeInTheDocument();
      expect(within(dialog).getByText('En seguimiento')).toBeInTheDocument();
      expect(within(dialog).getByText('Cerrado')).toBeInTheDocument();
    });

    it('shows the recorded actor when the user is unknown', async () => {
      server.use(
        http.get('*/auditoria', () =>
          HttpResponse.json(
            buildPage([
              buildItem({
                actor: 'anon@untrm.test',
                actorName: null,
              }),
            ]),
          ),
        ),
      );

      renderWithProviders(<AuditPage />);

      const table = await screen.findByRole('table');
      expect(within(table).getByText('anon@untrm.test')).toBeInTheDocument();
    });

    it('shows an unavailable record without exposing its identifier', async () => {
      server.use(
        http.get('*/auditoria', () =>
          HttpResponse.json(
            buildPage([
              buildItem({
                entity: 'Resolution',
                entityId: 'res-uuid-secret-99',
                entityLabel: null,
              }),
            ]),
          ),
        ),
      );

      renderWithProviders(<AuditPage />);

      const table = await screen.findByRole('table');
      expect(within(table).getByText('Resolución · registro no disponible')).toBeInTheDocument();
      expect(within(table).queryByText('res-uuid-secret-99')).not.toBeInTheDocument();
    });

    it('marks fields without a translation', async () => {
      const user = userEvent.setup({ delay: null });
      server.use(
        http.get('*/auditoria', () =>
          HttpResponse.json(
            buildPage([
              buildItem({
                before: { customInternalKey: 'old' },
                after: { customInternalKey: 'new' },
              }),
            ]),
          ),
        ),
      );

      renderWithProviders(<AuditPage />);
      await user.click(await screen.findByRole('button', { name: 'Ver detalle del registro 2' }));

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText('customInternalKey (sin traducir)')).toBeInTheDocument();
    });

    it('says no changes were recorded when before and after are null', async () => {
      const user = userEvent.setup({ delay: null });
      server.use(
        http.get('*/auditoria', () =>
          HttpResponse.json(
            buildPage([
              buildItem({
                action: 'LOGIN_SUCCESS',
                before: null,
                after: null,
              }),
            ]),
          ),
        ),
      );

      renderWithProviders(<AuditPage />);
      await user.click(await screen.findByRole('button', { name: 'Ver detalle del registro 2' }));

      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText(/Sin cambios de campos registrados/i)).toBeInTheDocument();
    });

    it('prefixes document type before AM-EPIS codes for ImprovementAction and Minutes (HU-096, T-096-53)', async () => {
      server.use(
        http.get('*/auditoria', () =>
          HttpResponse.json(
            buildPage([
              buildItem({
                id: 'aud-action',
                sequence: '10',
                entity: 'ImprovementAction',
                entityLabel: 'AM-EPIS-01/2026',
              }),
              buildItem({
                id: 'aud-minutes',
                sequence: '11',
                entity: 'Minutes',
                entityLabel: 'AM-EPIS-01/2026',
              }),
            ]),
          ),
        ),
      );

      renderWithProviders(<AuditPage />);

      expect(await screen.findByText('Acción de mejora AM-EPIS-01/2026')).toBeInTheDocument();
      expect(screen.getByText('Acta AM-EPIS-01/2026')).toBeInTheDocument();
    });
  });
});
