import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AttributeResultsResponseDto } from '@sigoa/shared';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { useTourPreviewStore } from '@/features/onboarding';
import {
  buildBelowTargetResponse,
  buildHistoryResponse,
  buildResultsResponse,
} from '@/test/attribute-results-fixtures';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { AttributeResultsPage } from './attribute-results-page';
import { RESULT_COLUMNS } from '../lib/result-columns';

const VIEW = [{ code: 'resultado.ver', scope: 'GLOBAL' as const }];
const RECALCULATE = [...VIEW, { code: 'resultado.recalcular', scope: 'GLOBAL' as const }];

const SEMESTERS = [
  {
    id: 'sem-1',
    code: '2026-I',
    startDate: '2026-03-01',
    endDate: '2026-07-31',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function useHandlers(
  results: AttributeResultsResponseDto | (() => Response),
  permissions: readonly { code: string; scope: 'GLOBAL' }[] = VIEW,
) {
  server.use(
    http.get('*/me/permissions', () => HttpResponse.json({ permissions })),
    http.get('*/semesters', () => HttpResponse.json({ items: SEMESTERS })),
    http.get('*/results/graduate-attributes', () =>
      typeof results === 'function' ? results() : HttpResponse.json(results),
    ),
    http.get('*/results/graduate-attributes/below-target', () =>
      HttpResponse.json(buildBelowTargetResponse()),
    ),
    http.get('*/results/graduate-attributes/:attributeId/history', () =>
      HttpResponse.json(buildHistoryResponse()),
    ),
  );
}

function withRow(overrides: Partial<AttributeResultsResponseDto['results'][number]>) {
  const base = buildResultsResponse();
  return buildResultsResponse({ results: [{ ...base.results[0]!, ...overrides }] });
}

describe('AttributeResultsPage (HU-061, T-061-21)', () => {
  it('shows the combined achievement with the MET and NOT_MET badges', async () => {
    const base = buildResultsResponse().results[0]!;
    useHandlers(
      buildResultsResponse({
        results: [
          base,
          {
            ...base,
            attributeId: 'ag-2',
            attributeCode: 'AG-C02',
            combinedAchievement: 55.5,
            meetsTarget: false,
          },
        ],
      }),
    );

    renderWithProviders(<AttributeResultsPage />, { permissions: VIEW });

    const table = await screen.findByRole('table', { name: /Resultados por Atributo/i });
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1]!).getByText('74 %')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Logrado')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('55.5 %')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('No logrado')).toBeInTheDocument();
    expect(screen.getByText(/Versión 1/)).toBeInTheDocument();
  });

  it('shows the incomplete measurement badge and the Sin medición text', async () => {
    useHandlers(withRow({ indirectAchievement: null, combinedAchievement: 80, incomplete: true }));

    renderWithProviders(<AttributeResultsPage />, { permissions: VIEW });

    expect(await screen.findByText('Medición incompleta')).toBeInTheDocument();
    expect(screen.getByText('Sin medición')).toBeInTheDocument();
  });

  it('shows the parameters used of a closed result', async () => {
    const user = userEvent.setup();
    useHandlers(
      buildResultsResponse({
        closed: true,
        results: [
          {
            ...buildResultsResponse().results[0]!,
            parametersSnapshot: {
              ...buildResultsResponse().results[0]!.parametersSnapshot,
              weights: { direct: 60, indirect: 40, source: 'PLAN_ASSESSMENT' },
            },
          },
        ],
      }),
    );

    renderWithProviders(<AttributeResultsPage />, { permissions: VIEW });

    expect(await screen.findByText('Cerrado')).toBeInTheDocument();
    await user.click(screen.getByText(/Parámetros usados/));
    expect(screen.getByText(/60 % \(Plan Assessment aprobado\)/)).toBeInTheDocument();
    expect(screen.getByText(/Peso indirecto/)).toBeInTheDocument();
    expect(screen.getByText(/80 de 100 evaluaciones/)).toBeInTheDocument();
  });

  it('shows the pending measurements notice', async () => {
    const base = buildResultsResponse().results[0]!;
    useHandlers(
      withRow({ parametersSnapshot: { ...base.parametersSnapshot, pendingMeasurements: 2 } }),
    );

    renderWithProviders(<AttributeResultsPage />, { permissions: VIEW });

    expect(
      await screen.findByText(/2 mediciones revisadas aún no tienen el Anexo 11 generado/),
    ).toBeInTheDocument();
  });

  it('shows the empty state when the version is 0', async () => {
    useHandlers(buildResultsResponse({ version: 0, results: [], calculatedAt: null }));

    renderWithProviders(<AttributeResultsPage />, { permissions: VIEW });

    expect(
      await screen.findByText('Aún no hay mediciones para calcular en este semestre'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('renders the example slot only during the tour, preview labels equal the real table headers and buttons', async () => {
    useHandlers(buildResultsResponse({ version: 0, results: [], calculatedAt: null }));

    renderWithProviders(<AttributeResultsPage />, { permissions: VIEW });
    await screen.findByText('Aún no hay mediciones para calcular en este semestre');

    expect(document.querySelector('[data-tour-preview]')).toBeNull();
    act(() => useTourPreviewStore.getState().show('columns-results'));
    expect(
      document.querySelector('[data-tour="page:preview-columns-results"] [data-tour-preview]'),
    ).not.toBeNull();
    // Los encabezados y botones de la vista salen de las mismas constantes que la tabla real.
    expect(
      Array.from(document.querySelectorAll('[data-tour-preview] [data-tour-item]')).map(
        (node) => node.textContent,
      ),
    ).toEqual(RESULT_COLUMNS.map((item) => item.label));
    expect(
      screen.queryByText('Aún no hay mediciones para calcular en este semestre'),
    ).not.toBeInTheDocument();
    act(() => useTourPreviewStore.getState().hide());
    expect(document.querySelector('[data-tour-preview]')).toBeNull();
    expect(
      screen.queryByText('Aún no hay mediciones para calcular en este semestre'),
    ).toBeInTheDocument();
  });

  it('shows loading and error states with a Spanish message', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    useHandlers(buildResultsResponse());
    server.use(
      http.get('*/results/graduate-attributes', async () => {
        await gate;
        return HttpResponse.json(
          { error: { code: 'ACCESS_DENIED', message: 'Denied', requestId: 'r-1' } },
          { status: 403 },
        );
      }),
    );

    renderWithProviders(<AttributeResultsPage />, { permissions: VIEW });

    expect((await screen.findAllByText('Cargando resultados…')).length).toBeGreaterThan(0);
    release();
    expect(
      await screen.findByText('No tienes permiso para ver los resultados por AG.'),
    ).toBeInTheDocument();
  });

  it('hides the recalculate button without resultado.recalcular and disables it when closed', async () => {
    useHandlers(buildResultsResponse(), VIEW);
    const view = renderWithProviders(<AttributeResultsPage />, { permissions: VIEW });
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: /Recalcular resultados/ })).not.toBeInTheDocument();
    view.unmount();

    useHandlers(buildResultsResponse({ closed: true }), RECALCULATE);
    renderWithProviders(<AttributeResultsPage />, { permissions: RECALCULATE });

    expect(await screen.findByRole('button', { name: /Recalcular resultados/ })).toBeDisabled();
  });

  it('reads the page with the keyboard', async () => {
    const user = userEvent.setup();
    let posts = 0;
    useHandlers(buildResultsResponse(), RECALCULATE);
    server.use(
      http.post('*/results/graduate-attributes/recalculate', () => {
        posts += 1;
        return HttpResponse.json(buildResultsResponse({ version: 2 }));
      }),
    );
    renderWithProviders(<AttributeResultsPage />, { permissions: RECALCULATE });
    const button = await screen.findByRole('button', { name: /Recalcular resultados/ });

    for (let step = 0; step < 10 && document.activeElement !== button; step += 1) {
      await user.tab();
    }
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');

    await waitFor(() => expect(screen.getByText(/Versión 2/)).toBeInTheDocument());
    await waitFor(() => expect(button).toBeEnabled());
    expect(posts).toBe(1);
  });

  it('shows the server message when the recalculation has nothing to calculate', async () => {
    const user = userEvent.setup();
    useHandlers(buildResultsResponse(), RECALCULATE);
    server.use(
      http.post('*/results/graduate-attributes/recalculate', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message:
                'El semestre «2026-I» tiene 2 mediciones revisadas sin Anexo 11 generado. Abre el Anexo 11 de cada una para generarlo y vuelve a recalcular.',
            },
          },
          { status: 409 },
        ),
      ),
    );
    renderWithProviders(<AttributeResultsPage />, { permissions: RECALCULATE });
    const button = await screen.findByRole('button', { name: /Recalcular resultados/ });

    await user.click(button);

    expect(
      await screen.findByText(/2 mediciones revisadas sin Anexo 11 generado/),
    ).toBeInTheDocument();
    await waitFor(() => expect(button).toBeEnabled());
  });

  it('keeps the generic message for other failures', async () => {
    const user = userEvent.setup();
    useHandlers(buildResultsResponse(), RECALCULATE);
    server.use(
      http.post('*/results/graduate-attributes/recalculate', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL_ERROR', message: 'Error interno.' } },
          { status: 500 },
        ),
      ),
    );
    renderWithProviders(<AttributeResultsPage />, { permissions: RECALCULATE });
    const button = await screen.findByRole('button', { name: /Recalcular resultados/ });

    await user.click(button);

    expect(
      await screen.findByText('No se pudo recalcular. Inténtalo nuevamente.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(button).toBeEnabled());
  });

  it('sends a single recalculation when the button is clicked twice while it is in flight', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let posts = 0;
    useHandlers(buildResultsResponse(), RECALCULATE);
    server.use(
      http.post('*/results/graduate-attributes/recalculate', async () => {
        posts += 1;
        await gate;
        return HttpResponse.json(buildResultsResponse({ version: 2 }));
      }),
    );
    renderWithProviders(<AttributeResultsPage />, { permissions: RECALCULATE });
    const button = await screen.findByRole('button', { name: /Recalcular resultados/ });

    await user.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    await user.click(button);
    release();

    await waitFor(() => expect(screen.getByText(/Versión 2/)).toBeInTheDocument());
    await waitFor(() => expect(button).toBeEnabled());
    expect(posts).toBe(1);
  });

  it('marks the four column headers for the tour (HU-095, T-095-30)', async () => {
    useHandlers(buildResultsResponse());

    renderWithProviders(<AttributeResultsPage />, { permissions: VIEW });

    const direct = await screen.findByRole('columnheader', { name: 'Logro directo' });
    expect(direct).toHaveAttribute('data-tour', 'page:results-direct-column');
    expect(screen.getByRole('columnheader', { name: 'Logro indirecto' })).toHaveAttribute(
      'data-tour',
      'page:results-indirect-column',
    );
    expect(screen.getByRole('columnheader', { name: 'Logro combinado' })).toHaveAttribute(
      'data-tour',
      'page:results-combined-column',
    );
    expect(screen.getByRole('columnheader', { name: 'Meta' })).toHaveAttribute(
      'data-tour',
      'page:results-goal-column',
    );
  });
});
