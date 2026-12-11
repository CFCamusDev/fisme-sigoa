import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { CourseOfferingsPage } from './course-offerings-page';

const EDIT_PERMISSIONS = [
  { code: 'academico.ver', scope: 'GLOBAL' as const },
  { code: 'academico.editar', scope: 'GLOBAL' as const },
];

const VIEW_ONLY_PERMISSIONS = [{ code: 'academico.ver', scope: 'GLOBAL' as const }];

const SEMESTERS = [
  {
    id: 'sem-1',
    code: '2026-II',
    startDate: '2026-08-01',
    endDate: '2026-12-15',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

const OFFERING_UNASSIGNED = {
  id: 'off-1',
  course: {
    id: 'course-1',
    code: 'SI-301',
    name: 'Gobierno de TI',
    cycle: 6,
    credits: 4,
  },
  semester: { id: 'sem-1', code: '2026-II' },
  group: 'A',
  teacher: null,
  updatedAt: '2026-08-01T10:00:00.000Z',
};

function setupDefaultHandlers() {
  server.use(
    http.get('*/semesters', () => HttpResponse.json({ items: SEMESTERS })),
    http.get('*/study-plans', () =>
      HttpResponse.json({
        items: [
          {
            id: 'sp-1',
            curriculumNumber: 4,
            version: 1,
            status: 'CURRENT',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        total: 1,
        page: 1,
        pageSize: 50,
      }),
    ),
    http.get('*/study-plans/sp-1/courses', () =>
      HttpResponse.json({
        items: [
          {
            id: 'course-1',
            cycle: 6,
            code: 'SI-301',
            name: 'Gobierno de TI',
            credits: 4,
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        total: 1,
        page: 1,
        pageSize: 100,
      }),
    ),
    http.get('*/course-offerings/teachers', () =>
      HttpResponse.json({
        items: [{ id: 'teacher-1', fullName: 'Ana Torres' }],
        total: 1,
        page: 1,
        pageSize: 100,
      }),
    ),
  );
}

describe('CourseOfferingsPage', () => {
  it('shows empty state and hides edit actions without academico.editar', async () => {
    setupDefaultHandlers();
    server.use(
      http.get('*/course-offerings', () =>
        HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }),
      ),
    );

    renderWithProviders(<CourseOfferingsPage />, { permissions: VIEW_ONLY_PERMISSIONS });

    expect(
      await screen.findByText('Aún no hay cursos abiertos en este semestre'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Abrir curso/i })).not.toBeInTheDocument();
  });

  it('sends a single open request on double click', async () => {
    const user = userEvent.setup();
    setupDefaultHandlers();
    let postCount = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/course-offerings', () =>
        HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }),
      ),
      http.post('*/course-offerings', async () => {
        postCount += 1;
        await gate;
        return HttpResponse.json(OFFERING_UNASSIGNED, { status: 201 });
      }),
    );

    renderWithProviders(<CourseOfferingsPage />, { permissions: EDIT_PERMISSIONS });

    const openBtn = await screen.findByRole('button', { name: /Abrir curso/i });
    await user.click(openBtn);

    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: /SI-301/i });
    await user.selectOptions(within(dialog).getByLabelText('Curso'), 'course-1');

    const submitBtn = within(dialog).getByRole('button', { name: 'Abrir curso' });
    await user.dblClick(submitBtn);

    await waitFor(() => expect(submitBtn).toBeDisabled());
    expect(postCount).toBe(1);

    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sends a single assign request on double click and shows unassigned badge text', async () => {
    const user = userEvent.setup();
    setupDefaultHandlers();
    let patchCount = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/course-offerings', () =>
        HttpResponse.json({
          items: [OFFERING_UNASSIGNED],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.patch('*/course-offerings/off-1/teacher', async () => {
        patchCount += 1;
        await gate;
        return HttpResponse.json({
          ...OFFERING_UNASSIGNED,
          teacher: { id: 'teacher-1', fullName: 'Ana Torres' },
        });
      }),
    );

    renderWithProviders(<CourseOfferingsPage />, { permissions: EDIT_PERMISSIONS });

    expect(await screen.findByText('Sin docente asignado')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Asignar docente/i }));

    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Docente'), 'teacher-1');

    const submitBtn = within(dialog).getByRole('button', { name: 'Guardar asignación' });
    await user.dblClick(submitBtn);

    await waitFor(() => expect(submitBtn).toBeDisabled());
    expect(patchCount).toBe(1);

    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows a link to view enrolled students per course offering row', async () => {
    setupDefaultHandlers();
    server.use(
      http.get('*/course-offerings', () =>
        HttpResponse.json({
          items: [OFFERING_UNASSIGNED],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<CourseOfferingsPage />, { permissions: VIEW_ONLY_PERMISSIONS });

    const link = await screen.findByRole('link', { name: /Ver matriculados/i });
    expect(link).toHaveAttribute('href', `/cursos-semestre/${OFFERING_UNASSIGNED.id}/matricula`);
  });

  it('links each row to its instruments and hides the link without instrumento.ver', async () => {
    setupDefaultHandlers();
    server.use(
      http.get('*/course-offerings', () =>
        HttpResponse.json({
          items: [OFFERING_UNASSIGNED],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    const { unmount } = renderWithProviders(<CourseOfferingsPage />, {
      permissions: [...VIEW_ONLY_PERMISSIONS, { code: 'instrumento.ver', scope: 'OWN' as const }],
    });

    const link = await screen.findByRole('link', { name: /Instrumentos/i });
    expect(link).toHaveAttribute('href', `/cursos-semestre/${OFFERING_UNASSIGNED.id}/instrumentos`);
    unmount();

    renderWithProviders(<CourseOfferingsPage />, { permissions: VIEW_ONLY_PERMISSIONS });
    expect(await screen.findByRole('link', { name: /Ver matriculados/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Instrumentos/i })).not.toBeInTheDocument();
  });
});

describe('CourseOfferingsPage blocked hint (HU-095, CA9)', () => {
  it('explains there is no semester and links to Semestres with the permission', async () => {
    setupDefaultHandlers();
    server.use(
      http.get('*/me/permissions', () =>
        HttpResponse.json({
          permissions: [
            { code: 'academico.ver', scope: 'GLOBAL' },
            { code: 'parametro.editar', scope: 'GLOBAL' },
          ],
        }),
      ),
    );
    server.use(http.get('*/semesters', () => HttpResponse.json({ items: [] })));

    renderWithProviders(<CourseOfferingsPage />, {
      permissions: [
        { code: 'academico.ver', scope: 'GLOBAL' },
        { code: 'parametro.editar', scope: 'GLOBAL' },
      ],
    });

    expect(await screen.findByRole('note')).toHaveTextContent('hace falta al menos un semestre');
    expect(await screen.findByRole('link', { name: /Ir a Semestres/ })).toHaveAttribute(
      'href',
      '/configuracion/semestres',
    );
  });

  it('asks the administrator without the permission', async () => {
    setupDefaultHandlers();
    server.use(
      http.get('*/me/permissions', () =>
        HttpResponse.json({ permissions: [{ code: 'academico.ver', scope: 'GLOBAL' }] }),
      ),
    );
    server.use(http.get('*/semesters', () => HttpResponse.json({ items: [] })));

    renderWithProviders(<CourseOfferingsPage />, {
      permissions: [{ code: 'academico.ver', scope: 'GLOBAL' }],
    });

    expect(await screen.findByText('Pídelo al Administrador.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ir a Semestres/ })).not.toBeInTheDocument();
  });
});
