import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  buildHistoryPoint,
  buildHistoryResponse,
  buildResultsResponse,
} from '@/test/attribute-results-fixtures';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { AttributeHistoryPanel } from './attribute-history-panel';
import { AttributeResultsPage } from './attribute-results-page';

const VIEW = [{ code: 'resultado.ver', scope: 'GLOBAL' as const }];
const ATTRIBUTES = [
  { attributeId: 'ag-1', attributeCode: 'AG-C01', attributeName: 'Análisis de problemas' },
  { attributeId: 'ag-2', attributeCode: 'AG-C02', attributeName: 'Diseño de soluciones' },
];

function useHistory(handler: Parameters<typeof http.get>[1]) {
  server.use(http.get('*/results/graduate-attributes/:attributeId/history', handler));
}

describe('AttributeHistoryPanel (HU-063, T-063-09)', () => {
  it('shows the series of the chosen attribute with the target line', async () => {
    useHistory(() => HttpResponse.json(buildHistoryResponse()));

    renderWithProviders(<AttributeHistoryPanel attributes={ATTRIBUTES} />, { permissions: VIEW });

    const table = await screen.findByRole('table', { name: /Resultados por semestre de AG-C01/ });
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1]!).getByText('2025-II')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('65 %')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('70 %')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('No cumple la meta')).toBeInTheDocument();
    // La meta cambió entre semestres: cada punto muestra la suya (D4).
    expect(within(rows[2]!).getByText('75 %')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Logrado')).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: /Evolución del logro combinado de AG-C01/ });
    expect(chart).toHaveAccessibleName(/2025-II: logro 65 %, meta 70 %/);
    expect(screen.getByText('Meta (línea discontinua)')).toBeInTheDocument();
  });

  it('requests the series of another attribute chosen with the keyboard-accessible select', async () => {
    const user = userEvent.setup();
    const requested: string[] = [];
    useHistory(({ params }) => {
      requested.push(String(params.attributeId));
      return HttpResponse.json(
        buildHistoryResponse({
          attributeId: String(params.attributeId),
          attributeCode: params.attributeId === 'ag-2' ? 'AG-C02' : 'AG-C01',
        }),
      );
    });

    renderWithProviders(<AttributeHistoryPanel attributes={ATTRIBUTES} />, { permissions: VIEW });
    await screen.findByRole('table', { name: /AG-C01/ });

    await user.selectOptions(screen.getByLabelText('Atributo del Graduado'), 'ag-2');

    expect(await screen.findByRole('table', { name: /AG-C02/ })).toBeInTheDocument();
    expect(requested).toEqual(['ag-1', 'ag-2']);
  });

  it('shows the loading state until the request is released and then settles', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    useHistory(async () => {
      await gate;
      return HttpResponse.json(buildHistoryResponse());
    });

    renderWithProviders(<AttributeHistoryPanel attributes={ATTRIBUTES} />, { permissions: VIEW });

    expect(await screen.findByText('Cargando histórico…')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    release();
    expect(await screen.findByRole('table', { name: /AG-C01/ })).toBeInTheDocument();
    expect(screen.queryByText('Cargando histórico…')).not.toBeInTheDocument();
  });

  it('shows an error with a retry that loads the series', async () => {
    const user = userEvent.setup();
    let calls = 0;
    useHistory(() => {
      calls += 1;
      return calls === 1
        ? HttpResponse.json(
            { error: { code: 'INTERNAL', message: 'Error de prueba', requestId: 'req-1' } },
            { status: 500 },
          )
        : HttpResponse.json(buildHistoryResponse());
    });

    renderWithProviders(<AttributeHistoryPanel attributes={ATTRIBUTES} />, { permissions: VIEW });

    expect(await screen.findByText('No se pudo cargar el histórico')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Reintentar/ }));

    expect(await screen.findByRole('table', { name: /AG-C01/ })).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('shows the empty state when the attribute has no results', async () => {
    useHistory(() => HttpResponse.json(buildHistoryResponse({ points: [] })));

    renderWithProviders(<AttributeHistoryPanel attributes={ATTRIBUTES} />, { permissions: VIEW });

    expect(
      await screen.findByText('Este AG aún no tiene resultados en ningún semestre'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('adds a note when there is a single semester and flags an incomplete measurement', async () => {
    useHistory(() =>
      HttpResponse.json(
        buildHistoryResponse({ points: [buildHistoryPoint({ incomplete: true })] }),
      ),
    );

    renderWithProviders(<AttributeHistoryPanel attributes={ATTRIBUTES} />, { permissions: VIEW });

    expect(await screen.findByText(/Solo hay un semestre con resultados/)).toBeInTheDocument();
    expect(screen.getByText('Medición incompleta')).toBeInTheDocument();
  });

  it('renders nothing without attributes', () => {
    const { container } = renderWithProviders(<AttributeHistoryPanel attributes={[]} />, {
      permissions: VIEW,
    });

    expect(container).toBeEmptyDOMElement();
  });

  it('is part of the results page for the attributes of the semester', async () => {
    server.use(
      http.get('*/me/permissions', () => HttpResponse.json({ permissions: VIEW })),
      http.get('*/semesters', () =>
        HttpResponse.json({
          items: [
            {
              id: 'sem-1',
              code: '2026-I',
              startDate: '2026-03-01',
              endDate: '2026-07-31',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
        }),
      ),
      http.get('*/results/graduate-attributes', () => HttpResponse.json(buildResultsResponse())),
      http.get('*/results/graduate-attributes/below-target', () =>
        HttpResponse.json({ semesterCode: '2026-I', version: 1, closed: false, items: [] }),
      ),
    );
    useHistory(() => HttpResponse.json(buildHistoryResponse()));

    renderWithProviders(<AttributeResultsPage />, { permissions: VIEW });

    expect(await screen.findByRole('heading', { name: 'Histórico por semestre' })).toBeVisible();
    await waitFor(() => expect(screen.getByRole('table', { name: /AG-C01/ })).toBeVisible());
  });
});
