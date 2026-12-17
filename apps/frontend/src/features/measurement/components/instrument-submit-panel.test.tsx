import { QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import type { InstrumentDto } from '@sigoa/shared';
import { useAuthStore } from '@/stores/auth.store';
import { server } from '@/test/msw/server';
import { createTestQueryClient, renderWithProviders } from '@/test/render';
import { InstrumentSubmitPanel } from './instrument-submit-panel';

const TEACHER_PERMISSIONS = [
  { code: 'instrumento.ver', scope: 'OWN' as const },
  { code: 'instrumento.editar', scope: 'OWN' as const },
  { code: 'instrumento.enviar', scope: 'OWN' as const },
];

function makeInstrument(overrides: Partial<InstrumentDto> = {}): InstrumentDto {
  return {
    id: 'inst-1',
    courseOfferingId: 'co-1',
    exampleCode: null,
    type: 'RUBRIC',
    title: 'Rúbrica de Tesis II',
    version: 1,
    status: 'DRAFT',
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

describe('InstrumentSubmitPanel (HU-057, INC-4)', () => {
  it('disables submit when indicator mapping is incomplete or criteria have unsaved changes', async () => {
    server.use(
      http.get('*/instruments/inst-1/indicators', () =>
        HttpResponse.json({
          attributeId: null,
          indicators: [],
          unmappedCriterionIds: ['crit-1'],
          complete: false,
          availableAttributes: [],
        }),
      ),
    );

    renderWithProviders(
      <InstrumentSubmitPanel instrument={makeInstrument()} hasUnsavedCriteriaChanges={false} />,
      { permissions: TEACHER_PERMISSIONS },
    );

    expect(
      await screen.findByText(/Completa todos los criterios e indicadores del AG/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar a aprobación' })).toBeDisabled();

    renderWithProviders(
      <InstrumentSubmitPanel instrument={makeInstrument()} hasUnsavedCriteriaChanges={true} />,
      { permissions: TEACHER_PERMISSIONS },
    );
    expect(
      await screen.findByText(/Guarda los cambios pendientes antes de enviar/i),
    ).toBeInTheDocument();
  });

  it('sends a single submit request on repeated clicks', async () => {
    const gate = createGate();
    let requestCount = 0;

    server.use(
      http.get('*/instruments/inst-1/indicators', () =>
        HttpResponse.json({
          attributeId: 'attr-1',
          indicators: [],
          unmappedCriterionIds: [],
          complete: true,
          availableAttributes: [],
        }),
      ),
      http.post('*/instruments/inst-1/submit', async () => {
        requestCount += 1;
        await gate.ready;
        return HttpResponse.json({
          id: 'inst-1',
          status: 'PENDING_APPROVAL',
          version: 1,
          updatedAt: '2026-12-08T10:00:00.000Z',
          observation: null,
        });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(
      <InstrumentSubmitPanel instrument={makeInstrument()} hasUnsavedCriteriaChanges={false} />,
      { permissions: TEACHER_PERMISSIONS },
    );

    const submitButton = await screen.findByRole('button', { name: 'Enviar a aprobación' });
    await waitFor(() => expect(submitButton).toBeEnabled());

    await user.dblClick(submitButton);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Enviando…' })).toBeDisabled();
    });
    expect(requestCount).toBe(1);

    gate.release();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Enviar a aprobación' })).toBeEnabled();
    });
  });

  it('shows the latest committee observation when RETURNED and review notice when PENDING_APPROVAL', async () => {
    renderWithProviders(
      <InstrumentSubmitPanel
        instrument={makeInstrument({
          status: 'RETURNED',
          observation: {
            id: 'obs-1',
            comment: 'Falta detallar el nivel inicial.',
            observedAt: '2026-12-08T10:00:00.000Z',
          },
        })}
        hasUnsavedCriteriaChanges={false}
      />,
      { permissions: TEACHER_PERMISSIONS },
    );

    expect(await screen.findByText(/Observación del Comité/i)).toBeInTheDocument();
    expect(screen.getByText('Falta detallar el nivel inicial.')).toBeInTheDocument();

    renderWithProviders(
      <InstrumentSubmitPanel
        instrument={makeInstrument({ status: 'PENDING_APPROVAL' })}
        hasUnsavedCriteriaChanges={false}
      />,
      { permissions: TEACHER_PERMISSIONS },
    );

    expect(await screen.findByText(/En revisión del Comité/i)).toBeInTheDocument();
  });

  it('creates a new version from an APPROVED instrument, navigates to it, and shows 409 error on failure', async () => {
    const queryClient = createTestQueryClient();
    useAuthStore.setState({
      user: {
        id: 'user-1',
        names: 'Docente',
        firstSurname: 'Prueba',
        secondSurname: null,
        email: 'docente@untrm.edu.pe',
      },
      accessToken: 'test-token',
      accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
      refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    queryClient.setQueryData(['me', 'permissions', 'user-1'], {
      permissions: TEACHER_PERMISSIONS,
    });

    server.use(
      http.get('*/auth/me/permissions', () =>
        HttpResponse.json({
          permissions: TEACHER_PERMISSIONS,
        }),
      ),
      http.post('*/instruments/inst-1/copy', () =>
        HttpResponse.json(
          {
            instrument: makeInstrument({
              id: 'inst-2',
              version: 2,
              status: 'DRAFT',
              sourceInstrumentId: 'inst-1',
            }),
          },
          { status: 201 },
        ),
      ),
    );

    const rootRoute = createRootRoute({ component: () => <Outlet /> });
    const currentRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/instrumentos/inst-1',
      component: () => (
        <InstrumentSubmitPanel
          instrument={makeInstrument({ status: 'APPROVED' })}
          hasUnsavedCriteriaChanges={false}
        />
      ),
    });
    const nextRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/instrumentos/$instrumentId',
      component: () => <p>Nuevo borrador v2</p>,
    });

    const router = createRouter({
      routeTree: rootRoute.addChildren([currentRoute, nextRoute]),
      history: createMemoryHistory({ initialEntries: ['/instrumentos/inst-1'] }),
    });

    const user = userEvent.setup();
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    const createVersionButton = await screen.findByRole('button', {
      name: 'Crear nueva versión',
    });
    await user.click(createVersionButton);

    expect(await screen.findByText('Nuevo borrador v2')).toBeInTheDocument();

    server.use(
      http.post('*/instruments/inst-1/copy', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'Ya existe la versión 2 de este instrumento.',
            },
          },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(
      <InstrumentSubmitPanel
        instrument={makeInstrument({ status: 'APPROVED' })}
        hasUnsavedCriteriaChanges={false}
      />,
      { permissions: TEACHER_PERMISSIONS },
    );
    await user.click(await screen.findByRole('button', { name: 'Crear nueva versión' }));
    expect(
      await screen.findByText('Ya existe la versión 2 de este instrumento.'),
    ).toBeInTheDocument();
  });

  it('hides submit and copy actions without permissions', () => {
    const { container } = renderWithProviders(
      <InstrumentSubmitPanel instrument={makeInstrument()} hasUnsavedCriteriaChanges={false} />,
      { permissions: [{ code: 'instrumento.ver', scope: 'OWN' }] },
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('names the noun of the type in the incomplete mapping message', async () => {
    server.use(
      http.get('*/instruments/inst-1/indicators', () =>
        HttpResponse.json({
          attributeId: null,
          indicators: [],
          unmappedCriterionIds: ['crit-1'],
          complete: false,
          availableAttributes: [],
        }),
      ),
    );

    for (const [type, plural] of [
      ['RUBRIC', 'criterios'],
      ['CHECKLIST', 'ítems'],
      ['OBSERVATION_GUIDE', 'aspectos'],
    ] as const) {
      const view = renderWithProviders(
        <InstrumentSubmitPanel
          instrument={makeInstrument({ type })}
          hasUnsavedCriteriaChanges={false}
        />,
        { permissions: TEACHER_PERMISSIONS },
      );

      expect(
        await screen.findByText(
          `Completa todos los ${plural} e indicadores del AG antes de enviar a aprobación.`,
        ),
      ).toBeInTheDocument();
      view.unmount();
    }
  });
});
