import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { InstrumentBuilderPage } from './instrument-builder-page';

const EDIT_PERMISSIONS = [
  { code: 'instrumento.ver', scope: 'OWN' as const },
  { code: 'instrumento.editar', scope: 'OWN' as const },
];

const VIEW_ONLY_PERMISSIONS = [{ code: 'instrumento.ver', scope: 'OWN' as const }];

function makeRubric(overrides: Record<string, unknown> = {}) {
  return {
    id: 'inst-1',
    courseOfferingId: 'co-1',
    exampleCode: null,
    type: 'RUBRIC' as const,
    title: 'Rúbrica de Tesis II',
    version: 1,
    status: 'DRAFT' as const,
    maxScore: 4,
    sourceInstrumentId: null,
    observation: null,
    criteria: [
      {
        id: 'crit-1',
        order: 1,
        description: 'Formulación del problema',
        levels: [
          { id: 'lvl-1', order: 1, label: 'Excelente', descriptor: 'Sobresaliente', score: 4 },
          { id: 'lvl-2', order: 2, label: 'Regular', descriptor: 'Básico', score: 2 },
        ],
      },
    ],
    createdAt: '2026-12-07T00:00:00.000Z',
    updatedAt: '2026-12-07T00:00:00.000Z',
    ...overrides,
  };
}

function makeChecklist10() {
  return {
    id: 'inst-check',
    courseOfferingId: 'co-1',
    exampleCode: null,
    type: 'CHECKLIST' as const,
    title: 'Lista de cotejo de informe final',
    version: 1,
    status: 'DRAFT' as const,
    maxScore: 20,
    sourceInstrumentId: null,
    observation: null,
    criteria: Array.from({ length: 10 }, (_, i) => ({
      id: `crit-${i + 1}`,
      order: i + 1,
      description: `Ítem ${i + 1}`,
      levels: [
        { id: `lvl-${i}-1`, order: 1, label: 'Sí', descriptor: '', score: 2 },
        { id: `lvl-${i}-2`, order: 2, label: 'No', descriptor: '', score: 0 },
      ],
    })),
    createdAt: '2026-12-07T00:00:00.000Z',
    updatedAt: '2026-12-07T00:00:00.000Z',
  };
}

function createGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

describe('InstrumentBuilderPage (HU-055, T-055-31)', () => {
  beforeEach(() => {
    server.use(
      http.get('*/instruments/:id/indicators', () =>
        HttpResponse.json({
          attributeId: null,
          indicators: [],
          unmappedCriterionIds: [],
          complete: false,
          availableAttributes: [],
        }),
      ),
    );
  });

  it('shows the maximum score returned by the server after saving', async () => {
    let currentInstrument = makeRubric();
    let savedBody: unknown = null;
    server.use(
      http.get('*/instruments/inst-1', () => HttpResponse.json({ instrument: currentInstrument })),
      http.put('*/instruments/inst-1/criteria', async ({ request }) => {
        savedBody = await request.json();
        currentInstrument = makeRubric({ maxScore: 20 });
        return HttpResponse.json({
          instrument: currentInstrument,
          changed: true,
        });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByTestId('instrument-max-score')).toHaveTextContent('4');

    const saveBtn = screen.getByRole('button', { name: 'Guardar criterios' });
    await user.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByTestId('instrument-max-score')).toHaveTextContent('20');
    });
    expect(savedBody).not.toBeNull();
  });

  it('shows the total of a ten-item checklist as read-only text', async () => {
    server.use(
      http.get('*/instruments/inst-check', () =>
        HttpResponse.json({ instrument: makeChecklist10() }),
      ),
    );

    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-check" />, {
      permissions: EDIT_PERMISSIONS,
    });

    const scoreEl = await screen.findByTestId('instrument-max-score');
    expect(scoreEl).toHaveTextContent('20');
    expect(scoreEl.tagName).toBe('P');
  });

  it('has no field to type the maximum score', async () => {
    server.use(
      http.get('*/instruments/inst-1', () => HttpResponse.json({ instrument: makeRubric() })),
    );

    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    await screen.findByText('Rúbrica de Tesis II');
    expect(screen.queryByLabelText(/puntaje máximo/i)).not.toBeInTheDocument();
  });

  it('builds the request body from the scale and the descriptors', async () => {
    const sentPayloads: Array<{ criteria: Array<{ description: string; levels: unknown[] }> }> = [];

    server.use(
      http.get('*/instruments/inst-1', () => HttpResponse.json({ instrument: makeRubric() })),
      http.put('*/instruments/inst-1/criteria', async ({ request }) => {
        const body = (await request.json()) as {
          criteria: Array<{ description: string; levels: unknown[] }>;
        };
        sentPayloads.push(body);
        return HttpResponse.json({ instrument: makeRubric(), changed: true });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    const descInput = await screen.findByLabelText('Criterio 1');
    await user.clear(descInput);
    await user.type(descInput, 'Criterio actualizado');

    await user.click(screen.getByRole('button', { name: 'Guardar criterios' }));

    await waitFor(() => expect(sentPayloads).toHaveLength(1));
    expect(sentPayloads[0]?.criteria[0]).toMatchObject({
      id: 'crit-1',
      description: 'Criterio actualizado',
      levels: [
        { label: 'Excelente', descriptor: 'Sobresaliente', score: 4 },
        { label: 'Regular', descriptor: 'Básico', score: 2 },
      ],
    });
  });

  it('renders an approved instrument and an example as read-only', async () => {
    server.use(
      http.get('*/instruments/inst-approved', () =>
        HttpResponse.json({ instrument: makeRubric({ id: 'inst-approved', status: 'APPROVED' }) }),
      ),
      http.get('*/instruments/inst-example', () =>
        HttpResponse.json({
          instrument: makeRubric({
            id: 'inst-example',
            courseOfferingId: null,
            exampleCode: 'INS-RUBRIC-TESIS2',
            status: 'APPROVED',
          }),
        }),
      ),
    );

    const { unmount } = renderWithProviders(
      <InstrumentBuilderPage instrumentId="inst-approved" />,
      { permissions: EDIT_PERMISSIONS },
    );

    expect(await screen.findByText(/ya no está en borrador ni observado/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar criterios' })).not.toBeInTheDocument();
    unmount();

    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-example" />, {
      permissions: EDIT_PERMISSIONS,
    });
    expect(await screen.findByText(/Ejemplo institucional de solo lectura/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar criterios' })).not.toBeInTheDocument();
  });

  it('hides the edit controls without instrumento.editar', async () => {
    server.use(
      http.get('*/instruments/inst-1', () => HttpResponse.json({ instrument: makeRubric() })),
    );

    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-1" />, {
      permissions: VIEW_ONLY_PERMISSIONS,
    });

    await screen.findByText('Rúbrica de Tesis II');
    expect(screen.queryByRole('button', { name: 'Guardar criterios' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Agregar criterio/i })).not.toBeInTheDocument();
  });

  it('shows the loading, error and not-found states', async () => {
    const gate = createGate();
    server.use(
      http.get('*/instruments/inst-loading', async () => {
        await gate.ready;
        return HttpResponse.json({ instrument: makeRubric() });
      }),
      http.get('*/instruments/inst-404', () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'No existe', requestId: 'r1' } },
          { status: 404 },
        ),
      ),
      http.get('*/instruments/inst-500', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL_ERROR', message: 'Fallo', requestId: 'r2' } },
          { status: 500 },
        ),
      ),
    );

    const { unmount } = renderWithProviders(<InstrumentBuilderPage instrumentId="inst-loading" />, {
      permissions: EDIT_PERMISSIONS,
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/Cargando instrumento/i);
    gate.release();
    await screen.findByText('Rúbrica de Tesis II');
    unmount();

    const { unmount: unmount404 } = renderWithProviders(
      <InstrumentBuilderPage instrumentId="inst-404" />,
      { permissions: EDIT_PERMISSIONS },
    );
    expect(await screen.findByText('Instrumento no encontrado')).toBeInTheDocument();
    unmount404();

    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-500" />, {
      permissions: EDIT_PERMISSIONS,
    });
    expect(await screen.findByText('No se pudo cargar el instrumento')).toBeInTheDocument();
  });

  it('declares an instrument with different scales per criterion as read-only', async () => {
    const mixedInstrument = makeRubric({
      criteria: [
        {
          id: 'crit-1',
          order: 1,
          description: 'Criterio 1',
          levels: [
            { id: 'l1', order: 1, label: 'Alto', descriptor: 'Desc', score: 4 },
            { id: 'l2', order: 2, label: 'Bajo', descriptor: 'Desc', score: 0 },
          ],
        },
        {
          id: 'crit-2',
          order: 2,
          description: 'Criterio 2',
          levels: [
            { id: 'l3', order: 1, label: 'Excelente', descriptor: 'Desc', score: 5 },
            { id: 'l4', order: 2, label: 'Regular', descriptor: 'Desc', score: 2 },
            { id: 'l5', order: 3, label: 'Bajo', descriptor: 'Desc', score: 0 },
          ],
        },
      ],
    });

    server.use(
      http.get('*/instruments/inst-mixed', () =>
        HttpResponse.json({ instrument: mixedInstrument }),
      ),
    );

    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-mixed" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByText(/escalas distintas por criterio/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar criterios' })).not.toBeInTheDocument();
  });

  it('sends a single save request on a double click while the first one is held', async () => {
    const gate = createGate();
    let putCalls = 0;

    server.use(
      http.get('*/instruments/inst-1', () => HttpResponse.json({ instrument: makeRubric() })),
      http.put('*/instruments/inst-1/criteria', async () => {
        putCalls += 1;
        await gate.ready;
        return HttpResponse.json({ instrument: makeRubric({ maxScore: 4 }), changed: true });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    const saveBtn = await screen.findByRole('button', { name: 'Guardar criterios' });
    await user.dblClick(saveBtn);

    await waitFor(() => expect(saveBtn).toBeDisabled());
    expect(putCalls).toBe(1);

    gate.release();
    await waitFor(() => expect(saveBtn).toBeEnabled());
  });

  it('offers a new version when the instrument is approved', async () => {
    server.use(
      http.get('*/instruments/inst-1', () =>
        HttpResponse.json({ instrument: makeRubric({ status: 'APPROVED' }) }),
      ),
    );

    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByRole('button', { name: 'Crear nueva versión' })).toBeInTheDocument();
    expect(
      screen.getByText(/El instrumento ya no está en borrador ni observado/i),
    ).toBeInTheDocument();
  });

  it('shows Sin puntaje instead of 0', async () => {
    server.use(
      http.get('*/instruments/inst-1', () =>
        HttpResponse.json({
          instrument: makeRubric({
            type: 'OBSERVATION_GUIDE',
            maxScore: 0,
          }),
        }),
      ),
    );

    renderWithProviders(<InstrumentBuilderPage instrumentId="inst-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByTestId('instrument-max-score')).toHaveTextContent(
      'Sin puntaje (guía cualitativa)',
    );
    expect(screen.queryByText('Puntaje máximo')).not.toBeInTheDocument();
  });
});
