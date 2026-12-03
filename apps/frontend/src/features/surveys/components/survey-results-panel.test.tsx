import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { surveyResultsFixture } from '../test/surveys-fixtures';
import { SurveyResultsPanel } from './SurveyResultsPanel';

const PERMISSIONS = [{ code: 'encuesta.ver', scope: 'GLOBAL' as const }];

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function useResults(body: unknown, status = 200) {
  server.use(
    http.get('*/surveys/survey-1/results', () => HttpResponse.json(body as object, { status })),
  );
}

describe('SurveyResultsPanel (HU-040, T-040-12, CA3)', () => {
  beforeEach(() => {
    // Recharts measures its container with ResizeObserver, which jsdom does not provide.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders one chart card with its data table for each item', async () => {
    useResults(surveyResultsFixture());

    renderWithProviders(<SurveyResultsPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    const oep1 = await screen.findByRole('region', {
      name: /OEP1 · Los graduados lideran proyectos de software/,
    });
    expect(
      within(oep1).getByRole('img', {
        name: /Gráfico de barras de OEP1.*Se evidencia totalmente: 50 %/,
      }),
    ).toBeInTheDocument();
    const table = within(oep1).getByRole('table', { name: /Datos de OEP1/ });
    const totalmente = within(table).getByRole('row', { name: /Se evidencia totalmente/ });
    expect(within(totalmente).getByText('4')).toBeInTheDocument();
    expect(within(totalmente).getByText('50 %')).toBeInTheDocument();

    const ag1 = screen.getByRole('region', { name: /AG-C01 · Aplica conocimientos/ });
    expect(within(ag1).queryByRole('img')).not.toBeInTheDocument();
    expect(within(ag1).getByText('Sin respuestas todavía.')).toBeInTheDocument();
    expect(within(ag1).getByText(/8 respondientes no contestaron este ítem/)).toBeInTheDocument();
  });

  it('shows percentage with es-PE format', async () => {
    useResults(surveyResultsFixture());

    renderWithProviders(<SurveyResultsPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    const table = await screen.findByRole('table', { name: /Datos de OEP1/ });
    expect(within(table).getByText('37.5 %')).toBeInTheDocument();
    expect(within(table).getByText('12.5 %')).toBeInTheDocument();
  });

  it('shows the final result and the minimum with text', async () => {
    useResults(surveyResultsFixture());

    renderWithProviders(<SurveyResultsPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    expect(await screen.findByText('8 respondientes')).toBeInTheDocument();
    expect(screen.getByText(/Mínimo alcanzado \(3\)/)).toBeInTheDocument();
    expect(screen.getByText(/Resultado definitivo calculado al cerrar/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actualizar' })).not.toBeInTheDocument();
  });

  it('shows the partial result notice for a published survey', async () => {
    useResults(
      surveyResultsFixture({
        surveyStatus: 'PUBLISHED',
        isFinal: false,
        totalRespondents: 2,
        minimumReached: false,
      }),
    );

    renderWithProviders(<SurveyResultsPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    expect(await screen.findByText(/Resultado parcial/)).toBeInTheDocument();
    expect(screen.getByText(/Por debajo del mínimo \(3\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeInTheDocument();
  });

  it('lists open answers by question', async () => {
    useResults(surveyResultsFixture());

    renderWithProviders(<SurveyResultsPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    const open = await screen.findByRole('region', { name: 'Respuestas abiertas' });
    expect(
      within(open).getByRole('heading', { name: 'Comentarios adicionales' }),
    ).toBeInTheDocument();
    expect(within(open).getByText('Fortalecer las prácticas')).toBeInTheDocument();
    expect(within(open).getByText('Más convenios con empresas')).toBeInTheDocument();
  });

  it('shows empty states without items nor open answers', async () => {
    useResults(surveyResultsFixture({ items: [], openAnswers: [], totalRespondents: 0 }));

    renderWithProviders(<SurveyResultsPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    expect(await screen.findByText('Esta encuesta no tiene ítems de OE o AG')).toBeInTheDocument();
    expect(screen.getByText('Sin respuestas abiertas.')).toBeInTheDocument();
  });

  it('shows loading and then refetches from the update button', async () => {
    const user = userEvent.setup();
    const gate = createGate();
    let calls = 0;
    server.use(
      http.get('*/surveys/survey-1/results', async () => {
        calls += 1;
        if (calls === 1) {
          await gate.promise;
        }
        return HttpResponse.json(
          surveyResultsFixture({ surveyStatus: 'PUBLISHED', isFinal: false }),
          { status: 200 },
        );
      }),
    );

    renderWithProviders(<SurveyResultsPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    expect((await screen.findAllByText('Cargando resultados…')).length).toBeGreaterThanOrEqual(1);
    gate.release();
    const button = await screen.findByRole('button', { name: 'Actualizar' });

    await user.click(button);
    await waitFor(() => expect(calls).toBe(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled());
  });

  it('shows an error state with retry', async () => {
    useResults({ code: 'INTERNAL_ERROR', message: 'Fallo temporal' }, 500);

    renderWithProviders(<SurveyResultsPanel surveyId="survey-1" />, { permissions: PERMISSIONS });

    expect(await screen.findByText('No se pudieron cargar los resultados')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reintentar/ })).toBeInTheDocument();
  });
});
