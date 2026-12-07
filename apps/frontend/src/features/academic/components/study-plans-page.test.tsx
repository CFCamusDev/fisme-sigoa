import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { StudyPlansPage } from './study-plans-page';

const EDIT_PERMISSIONS = [
  { code: 'academico.ver', scope: 'GLOBAL' as const },
  { code: 'academico.editar', scope: 'GLOBAL' as const },
];

const VIEW_ONLY_PERMISSIONS = [{ code: 'academico.ver', scope: 'GLOBAL' as const }];

const CURRENT_PLAN_4 = {
  id: 'sp-4',
  curriculumNumber: 4,
  version: 1,
  status: 'CURRENT' as const,
  createdAt: '2026-05-10T10:00:00.000Z',
  updatedAt: '2026-05-10T10:00:00.000Z',
};

const HISTORICAL_PLAN_5 = {
  id: 'sp-5',
  curriculumNumber: 5,
  version: 1,
  status: 'HISTORICAL' as const,
  createdAt: '2026-05-11T10:00:00.000Z',
  updatedAt: '2026-05-11T10:00:00.000Z',
};

describe('StudyPlansPage', () => {
  it('shows the loading state', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/study-plans', async () => {
        await gate;
        return HttpResponse.json({ items: [], page: 1, pageSize: 10, total: 0 });
      }),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: EDIT_PERMISSIONS });

    const loadingLabels = await screen.findAllByText('Cargando planes de estudio…');
    expect(loadingLabels.length).toBeGreaterThanOrEqual(1);

    release();
    expect(await screen.findByText('Aún no hay planes de estudio registrados')).toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({ items: [], page: 1, pageSize: 10, total: 0 }),
      ),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: EDIT_PERMISSIONS });

    expect(await screen.findByText('Aún no hay planes de estudio registrados')).toBeInTheDocument();
  });

  it('shows the error state with retry', async () => {
    const user = userEvent.setup();
    let shouldFail = true;

    server.use(
      http.get('*/study-plans', () => {
        if (shouldFail) {
          return HttpResponse.json(
            { error: { code: 'INTERNAL_ERROR', message: 'Fallo temporal' } },
            { status: 500 },
          );
        }
        return HttpResponse.json({ items: [CURRENT_PLAN_4], page: 1, pageSize: 10, total: 1 });
      }),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: EDIT_PERMISSIONS });

    expect(await screen.findByText('No pudimos cargar los planes de estudio')).toBeInTheDocument();

    shouldFail = false;
    await user.click(screen.getByRole('button', { name: /Reintentar/i }));

    expect(await screen.findByText('Currículo 4 · Versión 1')).toBeInTheDocument();
  });

  it('shows the current plan and the historical ones with icon and text', async () => {
    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({
          items: [CURRENT_PLAN_4, HISTORICAL_PLAN_5],
          page: 1,
          pageSize: 10,
          total: 2,
        }),
      ),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: EDIT_PERMISSIONS });

    expect(await screen.findByText('Currículo 4 · Versión 1')).toBeInTheDocument();
    expect(screen.getAllByText('Vigente').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Histórica')).toBeInTheDocument();
  });

  it('hides write actions without academico.editar', async () => {
    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({
          items: [CURRENT_PLAN_4, HISTORICAL_PLAN_5],
          page: 1,
          pageSize: 10,
          total: 2,
        }),
      ),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: VIEW_ONLY_PERMISSIONS });

    expect(await screen.findByText('Currículo 4 · Versión 1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Registrar plan/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Marcar como vigente/i })).not.toBeInTheDocument();
  });

  it('registers a curriculum and shows it as current', async () => {
    const user = userEvent.setup();
    let plans: (typeof CURRENT_PLAN_4)[] = [];

    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({
          items: plans,
          page: 1,
          pageSize: 10,
          total: plans.length,
        }),
      ),
      http.post('*/study-plans', async ({ request }) => {
        const body = (await request.json()) as {
          curriculumNumber: number;
          version: number;
          makeCurrent: boolean;
        };
        const created = {
          id: 'sp-created',
          curriculumNumber: body.curriculumNumber,
          version: body.version,
          status: 'CURRENT' as const,
          createdAt: '2026-05-12T10:00:00.000Z',
          updatedAt: '2026-05-12T10:00:00.000Z',
        };
        plans = [created];
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: EDIT_PERMISSIONS });

    const openButtons = await screen.findAllByRole('button', { name: /Registrar plan/i });
    await user.click(openButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Número de currículo'), '4');
    await user.type(within(dialog).getByLabelText('Versión'), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar plan' }));

    expect(await screen.findByText('Currículo 4 · Versión 1')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Plan de estudios registrado correctamente.',
    );
  });

  it('marks a plan as current after confirming and shows the previous as historical', async () => {
    const user = userEvent.setup();
    let items: Array<typeof CURRENT_PLAN_4 | typeof HISTORICAL_PLAN_5> = [
      CURRENT_PLAN_4,
      HISTORICAL_PLAN_5,
    ];

    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({
          items,
          page: 1,
          pageSize: 10,
          total: items.length,
        }),
      ),
      http.post('*/study-plans/sp-5/current', () => {
        const promoted = { ...HISTORICAL_PLAN_5, status: 'CURRENT' as const };
        const demoted = { ...CURRENT_PLAN_4, status: 'HISTORICAL' as const };
        items = [promoted, demoted];
        return HttpResponse.json(promoted, { status: 200 });
      }),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: EDIT_PERMISSIONS });

    const promoteButton = await screen.findByRole('button', {
      name: 'Marcar como vigente el currículo 5 versión 1',
    });
    await user.click(promoteButton);

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/El plan vigente actual pasará a histórico/i),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Marcar como vigente' }));

    expect(await screen.findByText('Currículo 5 · Versión 1')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Plan de estudios marcado como vigente.');
  });

  it('disables the confirm button while the request is in flight', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({
          items: [CURRENT_PLAN_4, HISTORICAL_PLAN_5],
          page: 1,
          pageSize: 10,
          total: 2,
        }),
      ),
      http.post('*/study-plans/sp-5/current', async () => {
        await gate;
        return HttpResponse.json({ ...HISTORICAL_PLAN_5, status: 'CURRENT' });
      }),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: EDIT_PERMISSIONS });

    await user.click(
      await screen.findByRole('button', { name: 'Marcar como vigente el currículo 5 versión 1' }),
    );

    const dialog = await screen.findByRole('dialog');
    const confirmButton = within(dialog).getByRole('button', { name: 'Marcar como vigente' });
    await user.click(confirmButton);

    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: 'Marcando…' })).toBeDisabled();
    });

    release();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows the duplicate error message', async () => {
    const user = userEvent.setup();

    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({
          items: [CURRENT_PLAN_4],
          page: 1,
          pageSize: 10,
          total: 1,
        }),
      ),
      http.post('*/study-plans', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'Ya existe un plan de estudios registrado con el currículo 4 y versión 1.',
            },
          },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: EDIT_PERMISSIONS });

    await user.click(await screen.findByRole('button', { name: /Registrar plan/i }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Número de currículo'), '4');
    await user.type(within(dialog).getByLabelText('Versión'), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar plan' }));

    expect(
      await within(dialog).findByText(
        'Ya existe un plan de estudios registrado con el currículo 4 y versión 1.',
      ),
    ).toBeInTheDocument();
  });

  it('paginates the table', async () => {
    const user = userEvent.setup();

    server.use(
      http.get('*/study-plans', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? 1);
        if (page === 2) {
          return HttpResponse.json({
            items: [
              {
                id: 'sp-page-2',
                curriculumNumber: 3,
                version: 1,
                status: 'HISTORICAL',
                createdAt: '2026-05-01T10:00:00.000Z',
                updatedAt: '2026-05-01T10:00:00.000Z',
              },
            ],
            page: 2,
            pageSize: 10,
            total: 11,
          });
        }

        return HttpResponse.json({
          items: [CURRENT_PLAN_4],
          page: 1,
          pageSize: 10,
          total: 11,
        });
      }),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: EDIT_PERMISSIONS });

    expect(await screen.findByText('Página 1 de 2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));

    expect(await screen.findByText('Página 2 de 2')).toBeInTheDocument();
    expect(screen.getByText('Currículo 3')).toBeInTheDocument();
  });

  it('is operable by keyboard', async () => {
    const user = userEvent.setup();

    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({
          items: [CURRENT_PLAN_4],
          page: 1,
          pageSize: 10,
          total: 1,
        }),
      ),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: EDIT_PERMISSIONS });

    const registerButton = await screen.findByRole('button', { name: /Registrar plan/i });
    registerButton.focus();
    expect(registerButton).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('shows the link to view courses of each study plan', async () => {
    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({
          items: [CURRENT_PLAN_4],
          page: 1,
          pageSize: 10,
          total: 1,
        }),
      ),
    );

    renderWithProviders(<StudyPlansPage />, { permissions: VIEW_ONLY_PERMISSIONS });

    const coursesLink = await screen.findByRole('link', {
      name: /Ver cursos del currículo 4 versión 1/i,
    });
    expect(coursesLink).toHaveAttribute('href', '/planes-estudio/sp-4/cursos');
    expect(
      screen.queryByRole('link', { name: /Matriz de alineamiento del currículo 4 versión 1/i }),
    ).not.toBeInTheDocument();
  });

  it('shows the alignment matrix link only with matriz.ver', async () => {
    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({
          items: [CURRENT_PLAN_4],
          page: 1,
          pageSize: 10,
          total: 1,
        }),
      ),
    );

    renderWithProviders(<StudyPlansPage />, {
      permissions: [...VIEW_ONLY_PERMISSIONS, { permission: 'matriz.ver', scope: 'GLOBAL' }],
    });

    const matrixLink = await screen.findByRole('link', {
      name: /Matriz de alineamiento del currículo 4 versión 1/i,
    });
    expect(matrixLink).toHaveAttribute('href', '/planes-estudio/sp-4/matriz');
  });
});
