import type { IndicatorMappingDto, InstrumentDto, InstrumentTypeDto } from '@sigoa/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { IndicatorMappingPanel } from './indicator-mapping-panel';

function makeInstrument(criteriaCount = 5, type: InstrumentTypeDto = 'RUBRIC'): InstrumentDto {
  return {
    id: 'inst-1',
    courseOfferingId: 'co-1',
    exampleCode: null,
    type,
    title: 'Instrumento de Tesis II',
    version: 1,
    status: 'DRAFT',
    maxScore: type === 'OBSERVATION_GUIDE' ? 0 : criteriaCount * 4,
    sourceInstrumentId: null,
    observation: null,
    criteria: Array.from({ length: criteriaCount }, (_, index) => ({
      id: `crit-${index + 1}`,
      order: index + 1,
      description: `${type === 'RUBRIC' ? 'Criterio' : 'Elemento'} ${index + 1}`,
      levels: [
        { id: `lvl-${index + 1}-1`, order: 1, label: 'Excelente', descriptor: 'Alto', score: 4 },
        { id: `lvl-${index + 1}-2`, order: 2, label: 'Básico', descriptor: 'Bajo', score: 1 },
      ],
    })),
    createdAt: '2026-12-07T00:00:00.000Z',
    updatedAt: '2026-12-07T00:00:00.000Z',
  };
}

function makeMapping(overrides: Partial<IndicatorMappingDto> = {}): IndicatorMappingDto {
  return {
    attributeId: null,
    indicators: [],
    unmappedCriterionIds: ['crit-1', 'crit-2', 'crit-3', 'crit-4', 'crit-5'],
    complete: false,
    availableAttributes: [{ id: 'attr-1', code: 'AG-C01', name: 'Comunicación efectiva' }],
    ...overrides,
  };
}

function createGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

describe('IndicatorMappingPanel (HU-056, T-056-17)', () => {
  it('saves the one-to-one mapping', async () => {
    let savedBody: unknown = null;
    let currentMapping: IndicatorMappingDto = makeMapping();
    const savedMapping: IndicatorMappingDto = makeMapping({
      attributeId: 'attr-1',
      complete: true,
      unmappedCriterionIds: [],
      indicators: Array.from({ length: 5 }, (_, index) => ({
        id: `ind-${index + 1}`,
        code: `ID0${index + 1}`,
        calculationMode: 'SUM',
        attributeId: 'attr-1',
        criterionIds: [`crit-${index + 1}`],
        maxScore: 4,
      })),
    });

    server.use(
      http.get('*/instruments/inst-1/indicators', () => HttpResponse.json(currentMapping)),
      http.put('*/instruments/inst-1/indicators', async ({ request }) => {
        savedBody = await request.json();
        currentMapping = savedMapping;
        return HttpResponse.json({ mapping: savedMapping, changed: true });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <IndicatorMappingPanel
        instrument={makeInstrument(5)}
        readOnly={false}
        hasUnsavedCriteriaChanges={false}
      />,
    );

    const saveButton = await screen.findByRole('button', { name: 'Guardar mapeo' });
    await user.click(saveButton);

    await waitFor(() => expect(saveButton).toBeEnabled());
    expect(savedBody).toEqual({ mode: 'ONE_TO_ONE', attributeId: 'attr-1' });
    expect(await screen.findByText('Mapeo completo')).toBeInTheDocument();
    expect(screen.getByText('ID05')).toBeInTheDocument();
  });

  it('shows the maximum score of each indicator', async () => {
    let savedBody: unknown = null;
    let currentMapping: IndicatorMappingDto = makeMapping();
    const savedMapping: IndicatorMappingDto = makeMapping({
      attributeId: 'attr-1',
      complete: true,
      unmappedCriterionIds: [],
      indicators: [
        {
          id: 'ind-1',
          code: 'ID01',
          calculationMode: 'SUM',
          attributeId: 'attr-1',
          criterionIds: ['crit-1', 'crit-2'],
          maxScore: 8,
        },
        {
          id: 'ind-2',
          code: 'ID02',
          calculationMode: 'SUM',
          attributeId: 'attr-1',
          criterionIds: ['crit-3', 'crit-4'],
          maxScore: 8,
        },
        {
          id: 'ind-3',
          code: 'ID03',
          calculationMode: 'SUM',
          attributeId: 'attr-1',
          criterionIds: ['crit-5'],
          maxScore: 4,
        },
      ],
    });

    server.use(
      http.get('*/instruments/inst-1/indicators', () => HttpResponse.json(currentMapping)),
      http.put('*/instruments/inst-1/indicators', async ({ request }) => {
        savedBody = await request.json();
        currentMapping = savedMapping;
        return HttpResponse.json({ mapping: savedMapping, changed: true });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <IndicatorMappingPanel
        instrument={makeInstrument(5)}
        readOnly={false}
        hasUnsavedCriteriaChanges={false}
      />,
    );

    await user.click(await screen.findByLabelText('Varios criterios por indicador'));
    await user.selectOptions(screen.getByLabelText('Indicador para criterio 1'), '0');
    await user.selectOptions(screen.getByLabelText('Indicador para criterio 2'), '0');
    await user.selectOptions(screen.getByLabelText('Indicador para criterio 3'), '1');
    await user.selectOptions(screen.getByLabelText('Indicador para criterio 4'), '1');
    await user.selectOptions(screen.getByLabelText('Indicador para criterio 5'), '2');

    const saveButton = screen.getByRole('button', { name: 'Guardar mapeo' });
    await user.click(saveButton);
    await waitFor(() => expect(saveButton).toBeEnabled());

    expect(savedBody).toEqual({
      mode: 'GROUPED',
      attributeId: 'attr-1',
      calculationMode: 'SUM',
      indicators: [
        { criterionIds: ['crit-1', 'crit-2'] },
        { criterionIds: ['crit-3', 'crit-4'] },
        { criterionIds: ['crit-5'] },
      ],
    });
    expect(await screen.findByRole('cell', { name: 'ID01' })).toBeInTheDocument();
    expect(screen.getAllByRole('cell', { name: '8' })).toHaveLength(2);
    expect(screen.getByRole('cell', { name: '4' })).toBeInTheDocument();
  });

  it('warns about criteria without an indicator', async () => {
    server.use(
      http.get('*/instruments/inst-1/indicators', () =>
        HttpResponse.json(
          makeMapping({
            attributeId: 'attr-1',
            complete: false,
            unmappedCriterionIds: ['crit-3'],
            indicators: [
              {
                id: 'ind-1',
                code: 'ID01',
                calculationMode: 'SUM',
                attributeId: 'attr-1',
                criterionIds: ['crit-1', 'crit-2'],
                maxScore: 8,
              },
            ],
          }),
        ),
      ),
    );

    renderWithProviders(
      <IndicatorMappingPanel
        instrument={makeInstrument(3)}
        readOnly={false}
        hasUnsavedCriteriaChanges={false}
      />,
    );

    expect(await screen.findByText('Mapeo incompleto')).toBeInTheDocument();
    expect(
      screen.getByText(/Estos criterios no tienen indicador y el instrumento no podrá enviarse/),
    ).toBeInTheDocument();
    expect(screen.getByText('3. Criterio 3')).toBeInTheDocument();
  });

  it('disables the controls while the criteria have unsaved changes', async () => {
    server.use(http.get('*/instruments/inst-1/indicators', () => HttpResponse.json(makeMapping())));

    renderWithProviders(
      <IndicatorMappingPanel
        instrument={makeInstrument(2)}
        readOnly={false}
        hasUnsavedCriteriaChanges={true}
      />,
    );

    expect(await screen.findByText('Guarda los criterios antes de mapear.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar mapeo' })).toBeDisabled();
    expect(screen.getByLabelText('Atributo del graduado')).toBeDisabled();
  });

  it('shows a read-only table without edit permission or when the instrument is not editable', async () => {
    server.use(
      http.get('*/instruments/inst-1/indicators', () =>
        HttpResponse.json(
          makeMapping({
            attributeId: 'attr-1',
            complete: true,
            unmappedCriterionIds: [],
            indicators: [
              {
                id: 'ind-1',
                code: 'ID01',
                calculationMode: 'AVERAGE',
                attributeId: 'attr-1',
                criterionIds: ['crit-1', 'crit-2'],
                maxScore: 4,
              },
            ],
          }),
        ),
      ),
    );

    renderWithProviders(
      <IndicatorMappingPanel
        instrument={makeInstrument(2)}
        readOnly={true}
        hasUnsavedCriteriaChanges={false}
      />,
    );

    expect(await screen.findByText('ID01')).toBeInTheDocument();
    expect(screen.getByText('Promedio')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar mapeo' })).not.toBeInTheDocument();
  });

  it('shows an empty state when the course has no available attribute', async () => {
    server.use(
      http.get('*/instruments/inst-1/indicators', () =>
        HttpResponse.json(
          makeMapping({
            availableAttributes: [],
            unmappedCriterionIds: ['crit-1'],
          }),
        ),
      ),
    );

    renderWithProviders(
      <IndicatorMappingPanel
        instrument={makeInstrument(1)}
        readOnly={false}
        hasUnsavedCriteriaChanges={false}
      />,
    );

    expect(
      await screen.findByText(
        'El curso no tiene un AG de medición directa en el Plan Assessment del semestre.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar mapeo' })).not.toBeInTheDocument();
  });

  it('shows the empty-criteria message', async () => {
    server.use(
      http.get('*/instruments/inst-1/indicators', () =>
        HttpResponse.json(makeMapping({ unmappedCriterionIds: [] })),
      ),
    );

    renderWithProviders(
      <IndicatorMappingPanel
        instrument={makeInstrument(0)}
        readOnly={false}
        hasUnsavedCriteriaChanges={false}
      />,
    );

    expect(
      await screen.findByText('Define y guarda los criterios antes de mapear indicadores.'),
    ).toBeInTheDocument();
  });

  it('shows the loading, error and retry states', async () => {
    const gate = createGate();
    let attempts = 0;

    server.use(
      http.get('*/instruments/inst-1/indicators', async () => {
        attempts += 1;
        if (attempts === 1) {
          await gate.ready;
          return HttpResponse.json(
            {
              error: {
                code: 'INTERNAL_ERROR',
                message: 'Fallo temporal de red',
                requestId: 'req-1',
              },
            },
            { status: 500 },
          );
        }
        return HttpResponse.json(makeMapping());
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <IndicatorMappingPanel
        instrument={makeInstrument(2)}
        readOnly={false}
        hasUnsavedCriteriaChanges={false}
      />,
    );

    const loadingStatus = await screen.findByRole('status');
    expect(loadingStatus).toHaveTextContent('Cargando mapeo de indicadores…');
    gate.release();

    const retryButton = await screen.findByRole('button', { name: 'Reintentar' });
    expect(
      screen.getByText('Ocurrió un error inesperado en el servidor. Inténtalo nuevamente.'),
    ).toBeInTheDocument();

    await user.click(retryButton);
    expect(await screen.findByRole('button', { name: 'Guardar mapeo' })).toBeInTheDocument();
  });

  it('shows the conflict message from the server', async () => {
    server.use(
      http.get('*/instruments/inst-1/indicators', () => HttpResponse.json(makeMapping())),
      http.put('*/instruments/inst-1/indicators', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'El instrumento ya fue aprobado y no puede editarse.',
              requestId: 'req-2',
            },
          },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <IndicatorMappingPanel
        instrument={makeInstrument(2)}
        readOnly={false}
        hasUnsavedCriteriaChanges={false}
      />,
    );

    const saveButton = await screen.findByRole('button', { name: 'Guardar mapeo' });
    await user.click(saveButton);

    await waitFor(() => expect(saveButton).toBeEnabled());
    expect(
      await screen.findByText('El instrumento ya fue aprobado y no puede editarse.'),
    ).toBeInTheDocument();
  });

  it('sends a single request when the save button is double clicked', async () => {
    const gate = createGate();
    let putCalls = 0;

    server.use(
      http.get('*/instruments/inst-1/indicators', () => HttpResponse.json(makeMapping())),
      http.put('*/instruments/inst-1/indicators', async () => {
        putCalls += 1;
        await gate.ready;
        return HttpResponse.json({
          mapping: makeMapping({ attributeId: 'attr-1', complete: true, unmappedCriterionIds: [] }),
          changed: true,
        });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <IndicatorMappingPanel
        instrument={makeInstrument(2)}
        readOnly={false}
        hasUnsavedCriteriaChanges={false}
      />,
    );

    const saveButton = await screen.findByRole('button', { name: 'Guardar mapeo' });
    await user.dblClick(saveButton);

    await waitFor(() => expect(saveButton).toBeDisabled());
    expect(putCalls).toBe(1);

    gate.release();
    await waitFor(() => expect(saveButton).toBeEnabled());
  });

  it('uses the noun of the instrument type in every mapping text', async () => {
    const cases: ReadonlyArray<{
      type: InstrumentTypeDto;
      singular: string;
      plural: string;
      capitalizedPlural: string;
    }> = [
      { type: 'RUBRIC', singular: 'criterio', plural: 'criterios', capitalizedPlural: 'Criterios' },
      { type: 'CHECKLIST', singular: 'ítem', plural: 'ítems', capitalizedPlural: 'Ítems' },
      {
        type: 'OBSERVATION_GUIDE',
        singular: 'aspecto',
        plural: 'aspectos',
        capitalizedPlural: 'Aspectos',
      },
    ];

    for (const item of cases) {
      server.use(
        http.get('*/instruments/inst-1/indicators', () =>
          HttpResponse.json(
            makeMapping({
              attributeId: 'attr-1',
              unmappedCriterionIds: ['crit-2'],
              indicators: [
                {
                  id: 'ind-1',
                  code: 'ID01',
                  attributeId: 'attr-1',
                  calculationMode: 'SUM',
                  maxScore: 4,
                  criterionIds: ['crit-1'],
                },
                {
                  id: 'ind-2',
                  code: 'ID02',
                  attributeId: 'attr-1',
                  calculationMode: 'SUM',
                  maxScore: 0,
                  criterionIds: [],
                },
              ],
            }),
          ),
        ),
      );

      const user = userEvent.setup();
      const view = renderWithProviders(
        <IndicatorMappingPanel
          instrument={makeInstrument(2, item.type)}
          readOnly={false}
          hasUnsavedCriteriaChanges={true}
        />,
      );

      expect(
        await screen.findByText(
          `Relaciona los ${item.plural} del instrumento con los indicadores del atributo del graduado.`,
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(`Guarda los ${item.plural} antes de mapear.`)).toBeInTheDocument();
      expect(screen.getByLabelText(`1 ${item.singular} = 1 indicador`)).toBeInTheDocument();
      const groupedRadio = screen.getByLabelText(`Varios ${item.plural} por indicador`);
      await user.click(groupedRadio);

      expect(screen.getByText(`Asignación de ${item.plural}`)).toBeInTheDocument();
      expect(screen.getByLabelText(`Indicador para ${item.singular} 1`)).toBeInTheDocument();
      expect(screen.getByText(`${item.capitalizedPlural} sin indicador`)).toBeInTheDocument();
      expect(
        screen.getByText(
          `Estos ${item.plural} no tienen indicador y el instrumento no podrá enviarse a aprobación:`,
        ),
      ).toBeInTheDocument();
      expect(
        screen.getByRole('columnheader', { name: item.capitalizedPlural }),
      ).toBeInTheDocument();
      expect(screen.getByText(`Sin ${item.plural}`)).toBeInTheDocument();

      if (item.type !== 'RUBRIC') {
        expect(screen.queryByText(/criterio/i)).not.toBeInTheDocument();
      }
      view.unmount();

      const emptyView = renderWithProviders(
        <IndicatorMappingPanel
          instrument={makeInstrument(0, item.type)}
          readOnly={false}
          hasUnsavedCriteriaChanges={false}
        />,
      );
      expect(await screen.findByText(`Sin ${item.plural} guardados`)).toBeInTheDocument();
      expect(
        screen.getByText(`Define y guarda los ${item.plural} antes de mapear indicadores.`),
      ).toBeInTheDocument();
      if (item.type !== 'RUBRIC') {
        expect(screen.queryByText(/criterio/i)).not.toBeInTheDocument();
      }
      emptyView.unmount();
    }
  });
});
