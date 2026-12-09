import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { improvementActionPrefillSearchSchema } from '@sigoa/shared';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import {
  buildBelowTargetItem,
  buildHistoryResponse,
  buildBelowTargetResponse,
  buildResultsResponse,
} from '@/test/attribute-results-fixtures';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { AttributeResultsPage } from './attribute-results-page';
import { BelowTargetAlert } from './below-target-alert';
import { buildImprovementActionPath } from './improvement-action-path';

const VIEW = [{ code: 'resultado.ver', scope: 'GLOBAL' as const }];
const WITH_ACTION = [...VIEW, { code: 'accion_mejora.editar', scope: 'GLOBAL' as const }];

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

function useBaseHandlers(permissions: readonly { code: string; scope: 'GLOBAL' }[]) {
  server.use(
    http.get('*/me/permissions', () => HttpResponse.json({ permissions })),
    http.get('*/semesters', () => HttpResponse.json({ items: SEMESTERS })),
    http.get('*/results/graduate-attributes/:attributeId/history', () =>
      HttpResponse.json(buildHistoryResponse()),
    ),
  );
}

describe('BelowTargetAlert (HU-062, T-062-11)', () => {
  it('shows the alert with the shortfall for an attribute below its target', async () => {
    renderWithProviders(
      <BelowTargetAlert items={[buildBelowTargetItem()]} onCreateAction={vi.fn()} />,
      { permissions: WITH_ACTION },
    );

    expect(
      await screen.findByText('1 Atributo del Graduado no cumple la meta'),
    ).toBeInTheDocument();
    expect(screen.getByText('No cumple la meta')).toBeInTheDocument();
    expect(screen.getByText(/65 % frente a una meta de 70 %\. Faltan 5 puntos\./)).toBeVisible();
  });

  it('renders nothing when every attribute meets the target', () => {
    const { container } = renderWithProviders(
      <BelowTargetAlert items={[]} onCreateAction={vi.fn()} />,
      { permissions: WITH_ACTION },
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('calls back with the attribute result when the action button is pressed', async () => {
    const user = userEvent.setup();
    const onCreateAction = vi.fn();
    const item = buildBelowTargetItem({ attributeResultId: 'result-9' });
    renderWithProviders(<BelowTargetAlert items={[item]} onCreateAction={onCreateAction} />, {
      permissions: WITH_ACTION,
    });

    await user.click(await screen.findByRole('button', { name: /Crear acción de mejora/ }));

    expect(onCreateAction).toHaveBeenCalledExactlyOnceWith(item);
  });

  it('hides the action button without accion_mejora.editar', async () => {
    renderWithProviders(
      <BelowTargetAlert items={[buildBelowTargetItem()]} onCreateAction={vi.fn()} />,
      { permissions: VIEW },
    );

    expect(await screen.findByText('No cumple la meta')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Crear acción de mejora/ }),
    ).not.toBeInTheDocument();
  });

  it('flags an incomplete measurement and reaches the button with the keyboard', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <BelowTargetAlert
        items={[buildBelowTargetItem({ incomplete: true })]}
        onCreateAction={vi.fn()}
      />,
      { permissions: WITH_ACTION },
    );

    expect(await screen.findByText('Medición incompleta')).toBeInTheDocument();
    const button = await screen.findByRole('button', { name: /Crear acción de mejora/ });
    await user.tab();
    expect(button).toHaveFocus();
  });
});

describe('buildImprovementActionPath (HU-062, CA2)', () => {
  it('opens the improvement action form prefilled with the attribute and the source result', () => {
    const path = buildImprovementActionPath({
      attributeResultId: 'result-1',
      attributeId: 'ag-1',
      semester: '2026-I',
    });

    const url = new URL(path, 'http://localhost');
    expect(url.pathname).toBe('/acciones-mejora/nueva');
    expect(
      improvementActionPrefillSearchSchema.parse(Object.fromEntries(url.searchParams)),
    ).toEqual({ attributeResultId: 'result-1', attributeId: 'ag-1', semester: '2026-I' });
  });

  it('encodes identifiers and rejects an invalid semester', () => {
    expect(
      buildImprovementActionPath({
        attributeResultId: 'a&b=c',
        attributeId: 'ag-1',
        semester: '2026-II',
      }),
    ).toContain('attributeResultId=a%26b%3Dc');
    expect(() =>
      buildImprovementActionPath({ attributeResultId: 'r', attributeId: 'a', semester: 'x' }),
    ).toThrow();
  });
});

describe('AttributeResultsPage below target alert (HU-062, T-062-11)', () => {
  it('shows the alert with the shortfall once the results are loaded', async () => {
    useBaseHandlers(WITH_ACTION);
    server.use(
      http.get('*/results/graduate-attributes', () => HttpResponse.json(buildResultsResponse())),
      http.get('*/results/graduate-attributes/below-target', () =>
        HttpResponse.json(buildBelowTargetResponse({ items: [buildBelowTargetItem()] })),
      ),
    );

    renderWithProviders(<AttributeResultsPage />, { permissions: WITH_ACTION });

    expect(
      await screen.findByText('1 Atributo del Graduado no cumple la meta'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Crear acción de mejora/ })).toBeEnabled();
  });

  it('shows no alert when every attribute meets the target', async () => {
    useBaseHandlers(WITH_ACTION);
    let belowTargetCalls = 0;
    server.use(
      http.get('*/results/graduate-attributes', () => HttpResponse.json(buildResultsResponse())),
      http.get('*/results/graduate-attributes/below-target', () => {
        belowTargetCalls += 1;
        return HttpResponse.json(buildBelowTargetResponse());
      }),
    );

    renderWithProviders(<AttributeResultsPage />, { permissions: WITH_ACTION });

    await screen.findByRole('table', { name: /Resultados por Atributo/i });
    await waitFor(() => expect(belowTargetCalls).toBe(1));
    await waitFor(() => expect(screen.queryByText('Verificando metas…')).not.toBeInTheDocument());
    expect(screen.queryByText(/no cumple/i)).not.toBeInTheDocument();
  });

  it('does not request the attributes below target until the main query returns results', async () => {
    useBaseHandlers(WITH_ACTION);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let belowTargetCalls = 0;
    server.use(
      http.get('*/results/graduate-attributes', async () => {
        await gate;
        return HttpResponse.json(buildResultsResponse());
      }),
      http.get('*/results/graduate-attributes/below-target', () => {
        belowTargetCalls += 1;
        return HttpResponse.json(buildBelowTargetResponse({ items: [buildBelowTargetItem()] }));
      }),
    );

    renderWithProviders(<AttributeResultsPage />, { permissions: WITH_ACTION });

    expect(await screen.findAllByText('Cargando resultados…')).not.toHaveLength(0);
    expect(belowTargetCalls).toBe(0);
    release();

    expect(
      await screen.findByText('1 Atributo del Graduado no cumple la meta'),
    ).toBeInTheDocument();
    expect(belowTargetCalls).toBe(1);
  });

  it('does not request the attributes below target while the semester has no results', async () => {
    useBaseHandlers(WITH_ACTION);
    let belowTargetCalls = 0;
    server.use(
      http.get('*/results/graduate-attributes', () =>
        HttpResponse.json(buildResultsResponse({ version: 0, results: [], calculatedAt: null })),
      ),
      http.get('*/results/graduate-attributes/below-target', () => {
        belowTargetCalls += 1;
        return HttpResponse.json(buildBelowTargetResponse());
      }),
    );

    renderWithProviders(<AttributeResultsPage />, { permissions: WITH_ACTION });

    expect(
      await screen.findByText('Aún no hay mediciones para calcular en este semestre'),
    ).toBeInTheDocument();
    expect(belowTargetCalls).toBe(0);
  });

  it('shows an error with a retry that recovers the alert', async () => {
    const user = userEvent.setup();
    useBaseHandlers(WITH_ACTION);
    let attempts = 0;
    server.use(
      http.get('*/results/graduate-attributes', () => HttpResponse.json(buildResultsResponse())),
      http.get('*/results/graduate-attributes/below-target', () => {
        attempts += 1;
        return attempts === 1
          ? HttpResponse.json(
              { error: { code: 'INTERNAL', message: 'Error', requestId: 'req-1' } },
              { status: 500 },
            )
          : HttpResponse.json(buildBelowTargetResponse({ items: [buildBelowTargetItem()] }));
      }),
    );

    renderWithProviders(<AttributeResultsPage />, { permissions: WITH_ACTION });

    expect(
      await screen.findByText(/No se pudo verificar qué AG no cumplen la meta/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(
      await screen.findByText('1 Atributo del Graduado no cumple la meta'),
    ).toBeInTheDocument();
    expect(attempts).toBe(2);
  });
});
