import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import type { InstrumentDto } from '@sigoa/shared';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { InstrumentReviewPanel } from './instrument-review-panel';

const PRESIDENT_PERMISSIONS = [
  { code: 'instrumento.aprobar', scope: 'GLOBAL' as const },
  { code: 'instrumento.observar', scope: 'GLOBAL' as const },
];

function makeInstrument(overrides: Partial<InstrumentDto> = {}): InstrumentDto {
  return {
    id: 'inst-1',
    courseOfferingId: 'co-1',
    exampleCode: null,
    type: 'RUBRIC',
    title: 'Rúbrica de Tesis II',
    version: 1,
    status: 'PENDING_APPROVAL',
    maxScore: 20,
    sourceInstrumentId: null,
    observation: null,
    criteria: [],
    createdAt: '2026-12-08T00:00:00.000Z',
    updatedAt: '2026-12-08T00:00:00.000Z',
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

describe('InstrumentReviewPanel (HU-057, T-057-19)', () => {
  it('hides review actions when status is not PENDING_APPROVAL or actor lacks permissions', () => {
    const { container: draftContainer } = renderWithProviders(
      <InstrumentReviewPanel instrument={makeInstrument({ status: 'DRAFT' })} />,
      { permissions: PRESIDENT_PERMISSIONS },
    );
    expect(draftContainer).toBeEmptyDOMElement();

    const { container: teacherContainer } = renderWithProviders(
      <InstrumentReviewPanel instrument={makeInstrument({ status: 'PENDING_APPROVAL' })} />,
      { permissions: [{ code: 'instrumento.enviar', scope: 'OWN' }] },
    );
    expect(teacherContainer).toBeEmptyDOMElement();
  });

  it('observes an instrument with a required comment', async () => {
    let observedBody: unknown = null;
    server.use(
      http.post('*/instruments/inst-1/observe', async ({ request }) => {
        observedBody = await request.json();
        return HttpResponse.json({
          id: 'inst-1',
          status: 'RETURNED',
          version: 1,
          updatedAt: '2026-12-08T10:00:00.000Z',
          observation: {
            id: 'obs-1',
            comment: 'Precisar los niveles.',
            observedAt: '2026-12-08T10:00:00.000Z',
          },
        });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<InstrumentReviewPanel instrument={makeInstrument()} />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    await user.click(await screen.findByRole('button', { name: 'Observar' }));
    await user.click(screen.getByRole('button', { name: 'Enviar observación' }));

    expect(await screen.findByText(/comentario es obligatorio/i)).toBeInTheDocument();

    await user.type(
      screen.getByLabelText('Comentario de observación'),
      '  Precisar los niveles.  ',
    );
    await user.click(screen.getByRole('button', { name: 'Enviar observación' }));

    await waitFor(() => {
      expect(observedBody).toEqual({ comment: 'Precisar los niveles.' });
    });
  });

  it('sends a single observe request when the form is submitted twice', async () => {
    const gate = createGate();
    let requestCount = 0;

    server.use(
      http.post('*/instruments/inst-1/observe', async () => {
        requestCount += 1;
        await gate.ready;
        return HttpResponse.json({
          id: 'inst-1',
          status: 'RETURNED',
          version: 1,
          updatedAt: '2026-12-08T10:00:00.000Z',
          observation: {
            id: 'obs-1',
            comment: 'Ajustar criterio 1.',
            observedAt: '2026-12-08T10:00:00.000Z',
          },
        });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<InstrumentReviewPanel instrument={makeInstrument()} />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    await user.click(await screen.findByRole('button', { name: 'Observar' }));
    await user.type(screen.getByLabelText('Comentario de observación'), 'Ajustar criterio 1.');

    const submitButton = screen.getByRole('button', { name: 'Enviar observación' });
    await user.dblClick(submitButton);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Observando…' })).toBeDisabled();
    });
    expect(requestCount).toBe(1);

    gate.release();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('sends a single approve request on repeated clicks', async () => {
    const gate = createGate();
    let requestCount = 0;

    server.use(
      http.post('*/instruments/inst-1/approve', async () => {
        requestCount += 1;
        await gate.ready;
        return HttpResponse.json({
          id: 'inst-1',
          status: 'APPROVED',
          version: 1,
          updatedAt: '2026-12-08T10:00:00.000Z',
          observation: null,
        });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<InstrumentReviewPanel instrument={makeInstrument()} />, {
      permissions: PRESIDENT_PERMISSIONS,
    });

    await user.click(await screen.findByRole('button', { name: 'Aprobar instrumento' }));
    expect(
      screen.getByText(/Al aprobar, el instrumento queda bloqueado para el semestre/i),
    ).toBeInTheDocument();

    const confirmButton = screen.getByRole('button', { name: 'Aprobar' });
    await user.dblClick(confirmButton);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Aprobando…' })).toBeDisabled();
    });
    expect(requestCount).toBe(1);

    gate.release();
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });
  });

  it('names the noun of the type in the review description', async () => {
    for (const [type, plural] of [
      ['RUBRIC', 'criterios'],
      ['CHECKLIST', 'ítems'],
      ['OBSERVATION_GUIDE', 'aspectos'],
    ] as const) {
      const view = renderWithProviders(
        <InstrumentReviewPanel instrument={makeInstrument({ type })} />,
        { permissions: PRESIDENT_PERMISSIONS },
      );

      expect(
        await screen.findByText(
          `Evalúa los ${plural} e indicadores del instrumento para aprobarlo u observarlo.`,
        ),
      ).toBeInTheDocument();
      view.unmount();
    }
  });
});
