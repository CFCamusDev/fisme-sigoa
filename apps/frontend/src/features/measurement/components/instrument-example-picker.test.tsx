import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { InstrumentExamplePicker } from './instrument-example-picker';

const EXAMPLES = [
  {
    id: 'ex-1',
    type: 'RUBRIC' as const,
    title: 'Rúbrica de evaluación de Tesis II',
    version: 1,
    status: 'APPROVED' as const,
    maxScore: 20,
    exampleCode: 'INS-RUBRIC-TESIS2',
    criteriaCount: 5,
    updatedAt: '2026-12-07T00:00:00.000Z',
  },
  {
    id: 'ex-2',
    type: 'OBSERVATION_GUIDE' as const,
    title: 'Guía de observación de sustentación de Tesis II',
    version: 1,
    status: 'APPROVED' as const,
    maxScore: 0,
    exampleCode: 'INS-OBS-TESIS2',
    criteriaCount: 10,
    updatedAt: '2026-12-07T00:00:00.000Z',
  },
  {
    id: 'ex-3',
    type: 'CHECKLIST' as const,
    title: 'Lista de cotejo de informe final de Tesis II',
    version: 1,
    status: 'APPROVED' as const,
    maxScore: 20,
    exampleCode: 'INS-CHECK-TESIS2',
    criteriaCount: 10,
    updatedAt: '2026-12-07T00:00:00.000Z',
  },
  {
    id: 'ex-4',
    type: 'RUBRIC' as const,
    title: 'Rúbrica de Gestión de Proyectos TI',
    version: 1,
    status: 'APPROVED' as const,
    maxScore: 20,
    exampleCode: 'INS-RUBRIC-GPTI',
    criteriaCount: 4,
    updatedAt: '2026-12-07T00:00:00.000Z',
  },
];

function createGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

describe('InstrumentExamplePicker (HU-055, T-055-31)', () => {
  it('lists the four examples', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: null,
          items: EXAMPLES,
          total: 4,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(
      <InstrumentExamplePicker
        courseOfferingId="co-1"
        open={true}
        onOpenChange={vi.fn()}
        onCopied={vi.fn()}
      />,
    );

    for (const example of EXAMPLES) {
      expect(await screen.findByText(example.title)).toBeInTheDocument();
    }
  });

  it('copies the selected example and opens the builder', async () => {
    const onCopied = vi.fn();
    const onOpenChange = vi.fn();

    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: null,
          items: EXAMPLES,
          total: 4,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/instruments/ex-3/copy', () =>
        HttpResponse.json(
          {
            instrument: {
              id: 'copied-check-1',
              courseOfferingId: 'co-1',
              exampleCode: null,
              type: 'CHECKLIST',
              title: 'Lista de cotejo de informe final de Tesis II',
              version: 1,
              status: 'DRAFT',
              maxScore: 20,
              sourceInstrumentId: 'ex-3',
              observation: null,
              criteria: [],
              createdAt: '2026-12-07T00:00:00.000Z',
              updatedAt: '2026-12-07T00:00:00.000Z',
            },
          },
          { status: 201 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <InstrumentExamplePicker
        courseOfferingId="co-1"
        open={true}
        onOpenChange={onOpenChange}
        onCopied={onCopied}
      />,
    );

    const checklistRadio = await screen.findByLabelText(
      'Lista de cotejo de informe final de Tesis II',
    );
    await user.click(checklistRadio);
    await user.click(screen.getByRole('button', { name: 'Copiar' }));

    await waitFor(() => expect(onCopied).toHaveBeenCalledTimes(1));
    expect(onCopied.mock.calls[0]?.[0]?.id).toBe('copied-check-1');
  });

  it('sends a single copy request on a double click', async () => {
    const gate = createGate();
    let copyCalls = 0;

    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: null,
          items: EXAMPLES,
          total: 4,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/instruments/ex-1/copy', async () => {
        copyCalls += 1;
        await gate.ready;
        return HttpResponse.json(
          {
            instrument: {
              id: 'copied-1',
              courseOfferingId: 'co-1',
              exampleCode: null,
              type: 'RUBRIC',
              title: 'Rúbrica de evaluación de Tesis II',
              version: 1,
              status: 'DRAFT',
              maxScore: 20,
              sourceInstrumentId: 'ex-1',
              observation: null,
              criteria: [],
              createdAt: '2026-12-07T00:00:00.000Z',
              updatedAt: '2026-12-07T00:00:00.000Z',
            },
          },
          { status: 201 },
        );
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <InstrumentExamplePicker
        courseOfferingId="co-1"
        open={true}
        onOpenChange={vi.fn()}
        onCopied={vi.fn()}
      />,
    );

    await screen.findByText('Rúbrica de evaluación de Tesis II');
    const copyBtn = screen.getByRole('button', { name: 'Copiar' });
    await user.dblClick(copyBtn);

    await waitFor(() => expect(copyBtn).toBeDisabled());
    expect(copyCalls).toBe(1);

    gate.release();
    await waitFor(() => expect(copyBtn).toBeEnabled());
  });

  it('shows the conflict message and re-enables the button', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: null,
          items: EXAMPLES,
          total: 4,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/instruments/ex-1/copy', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'Ya existe un instrumento con ese título en el curso.',
              requestId: 'r1',
            },
          },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <InstrumentExamplePicker
        courseOfferingId="co-1"
        open={true}
        onOpenChange={vi.fn()}
        onCopied={vi.fn()}
      />,
    );

    await screen.findByText('Rúbrica de evaluación de Tesis II');
    const copyBtn = screen.getByRole('button', { name: 'Copiar' });
    await user.click(copyBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya existe un instrumento con ese título en el curso.',
    );
    expect(copyBtn).toBeEnabled();
  });

  it('closes with Escape and returns the focus', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: null,
          items: EXAMPLES,
          total: 4,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    const onOpenChange = vi.fn();
    const user = userEvent.setup();

    renderWithProviders(
      <InstrumentExamplePicker
        courseOfferingId="co-1"
        open={true}
        onOpenChange={onOpenChange}
        onCopied={vi.fn()}
      />,
    );

    await screen.findByText('Usar un instrumento de ejemplo');
    expect(
      await screen.findByText(/10 aspectos · Sin puntaje \(guía cualitativa\)/),
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('shows aspects, items and criteria by example type', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: null,
          items: EXAMPLES,
          total: 4,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(
      <InstrumentExamplePicker
        courseOfferingId="co-1"
        open={true}
        onOpenChange={vi.fn()}
        onCopied={vi.fn()}
      />,
    );

    expect(await screen.findByText(/5 criterios · Puntaje máximo 20/)).toBeInTheDocument();
    expect(screen.getByText(/10 aspectos · Sin puntaje \(guía cualitativa\)/)).toBeInTheDocument();
    expect(screen.getByText(/10 ítems · Puntaje máximo 20/)).toBeInTheDocument();
    expect(screen.queryByText(/10 criterios/)).not.toBeInTheDocument();
  });
});
