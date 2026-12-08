import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { OfferingInstrumentsPage } from './offering-instruments-page';

const EDIT_PERMISSIONS = [
  { code: 'instrumento.ver', scope: 'OWN' as const },
  { code: 'instrumento.editar', scope: 'OWN' as const },
];

function createGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

describe('OfferingInstrumentsPage (HU-055, T-055-31)', () => {
  it('lists the instruments of the course with the course name', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [
            {
              id: 'inst-1',
              type: 'RUBRIC',
              title: 'Rúbrica final',
              version: 1,
              status: 'DRAFT',
              maxScore: 20,
              exampleCode: null,
              criteriaCount: 5,
              updatedAt: '2026-12-07T00:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByText('Instrumentos de Tesis II')).toBeInTheDocument();
    expect(screen.getByText('Rúbrica final')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    expect(await screen.findByText('Este curso aún no tiene instrumentos')).toBeInTheDocument();
  });

  it('creates an instrument and opens the builder', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/instruments', () =>
        HttpResponse.json(
          {
            instrument: {
              id: 'new-inst-1',
              courseOfferingId: 'co-1',
              exampleCode: null,
              type: 'RUBRIC',
              title: 'Rúbrica creada',
              version: 1,
              status: 'DRAFT',
              maxScore: 0,
              sourceInstrumentId: null,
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
    const { router } = renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    await user.click(await screen.findByRole('button', { name: /Crear instrumento/i }));
    await user.type(screen.getByLabelText('Título'), 'Rúbrica creada');
    await user.click(screen.getByRole('button', { name: 'Crear instrumento' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/instrumentos/new-inst-1');
    });
  });

  it('shows the conflict message for a repeated title', async () => {
    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/instruments', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'Ya existe un instrumento con ese título.',
              requestId: 'r1',
            },
          },
          { status: 409 },
        ),
      ),
    );

    const user = userEvent.setup();
    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    await user.click(await screen.findByRole('button', { name: /Crear instrumento/i }));
    await user.type(screen.getByLabelText('Título'), 'Rúbrica repetida');
    await user.click(screen.getByRole('button', { name: 'Crear instrumento' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya existe un instrumento con ese título.',
    );
  });

  it('sends a single create request on a double click', async () => {
    const gate = createGate();
    let postCalls = 0;

    server.use(
      http.get('*/instruments', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Tesis II', semesterCode: '2026-II' },
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/instruments', async () => {
        postCalls += 1;
        await gate.ready;
        return HttpResponse.json(
          {
            instrument: {
              id: 'new-inst-2',
              courseOfferingId: 'co-1',
              exampleCode: null,
              type: 'RUBRIC',
              title: 'Rúbrica doble clic',
              version: 1,
              status: 'DRAFT',
              maxScore: 0,
              sourceInstrumentId: null,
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
    renderWithProviders(<OfferingInstrumentsPage offeringId="co-1" />, {
      permissions: EDIT_PERMISSIONS,
    });

    await user.click(await screen.findByRole('button', { name: /Crear instrumento/i }));
    await user.type(screen.getByLabelText('Título'), 'Rúbrica doble clic');

    const submitBtn = screen.getByRole('button', { name: 'Crear instrumento' });
    await user.dblClick(submitBtn);

    await waitFor(() => expect(submitBtn).toBeDisabled());
    expect(postCalls).toBe(1);

    gate.release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
