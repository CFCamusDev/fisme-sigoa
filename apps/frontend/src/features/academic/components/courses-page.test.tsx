import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { CoursesPage } from './courses-page';

const ALL_ACADEMIC_PERMISSIONS = [
  { code: 'academico.ver', scope: 'GLOBAL' as const },
  { code: 'academico.editar', scope: 'GLOBAL' as const },
  { code: 'academico.importar', scope: 'GLOBAL' as const },
];

const VIEW_ONLY_PERMISSIONS = [{ code: 'academico.ver', scope: 'GLOBAL' as const }];

const SAMPLE_PLAN = {
  id: 'sp-1',
  curriculumNumber: 4,
  version: 1,
  status: 'CURRENT' as const,
  createdAt: '2026-05-10T10:00:00.000Z',
  updatedAt: '2026-05-10T10:00:00.000Z',
};

describe('CoursesPage', () => {
  it('shows loading, empty and error states', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let mode: 'empty' | 'error' = 'empty';

    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({ items: [SAMPLE_PLAN], page: 1, pageSize: 50, total: 1 }),
      ),
      http.get('*/study-plans/sp-1/courses', async () => {
        if (mode === 'empty') {
          await gate;
          return HttpResponse.json({ items: [], page: 1, pageSize: 20, total: 0 });
        }
        return HttpResponse.json(
          { error: { code: 'INTERNAL_ERROR', message: 'Fallo al listar' } },
          { status: 500 },
        );
      }),
    );

    renderWithProviders(<CoursesPage studyPlanId="sp-1" />, {
      permissions: ALL_ACADEMIC_PERMISSIONS,
    });

    const loadingLabels = await screen.findAllByText('Cargando cursos del plan…');
    expect(loadingLabels.length).toBeGreaterThanOrEqual(1);
    release();
    expect(await screen.findByText('Este plan aún no tiene cursos')).toBeInTheDocument();

    mode = 'error';
    renderWithProviders(<CoursesPage studyPlanId="sp-1" />, {
      permissions: ALL_ACADEMIC_PERMISSIONS,
    });
    expect(await screen.findByText('No pudimos cargar los cursos')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
  });

  it('lists the courses ordered by cycle', async () => {
    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({ items: [SAMPLE_PLAN], page: 1, pageSize: 50, total: 1 }),
      ),
      http.get('*/study-plans/sp-1/courses', () =>
        HttpResponse.json({
          items: [
            {
              id: 'c-1',
              cycle: 1,
              code: 'SI-101',
              name: 'Algoritmos',
              credits: 4,
              createdAt: '2026-05-10T10:00:00.000Z',
            },
            {
              id: 'c-2',
              cycle: 2,
              code: 'SI-201',
              name: 'Base de Datos',
              credits: 4,
              createdAt: '2026-05-10T10:00:00.000Z',
            },
          ],
          page: 1,
          pageSize: 20,
          total: 2,
        }),
      ),
    );

    renderWithProviders(<CoursesPage studyPlanId="sp-1" />, {
      permissions: ALL_ACADEMIC_PERMISSIONS,
    });

    expect(await screen.findByText('SI-101')).toBeInTheDocument();
    expect(screen.getByText('SI-201')).toBeInTheDocument();
    expect(screen.getByText(/Cursos · Currículo 4 \(Versión 1\)/i)).toBeInTheDocument();
  });

  it('hides the register and import actions without the permissions', async () => {
    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({ items: [SAMPLE_PLAN], page: 1, pageSize: 50, total: 1 }),
      ),
      http.get('*/study-plans/sp-1/courses', () =>
        HttpResponse.json({ items: [], page: 1, pageSize: 20, total: 0 }),
      ),
    );

    renderWithProviders(<CoursesPage studyPlanId="sp-1" />, {
      permissions: VIEW_ONLY_PERMISSIONS,
    });

    await screen.findByText('Este plan aún no tiene cursos');
    expect(screen.queryByRole('button', { name: /Registrar curso/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importar cursos/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Descargar plantilla/i })).not.toBeInTheDocument();
  });

  it('registers a course and shows it in the list', async () => {
    const user = userEvent.setup();
    const courses: Array<{
      id: string;
      cycle: number;
      code: string;
      name: string;
      credits: number;
      createdAt: string;
    }> = [];

    server.use(
      http.get('*/study-plans', () =>
        HttpResponse.json({ items: [SAMPLE_PLAN], page: 1, pageSize: 50, total: 1 }),
      ),
      http.get('*/study-plans/sp-1/courses', () =>
        HttpResponse.json({ items: courses, page: 1, pageSize: 20, total: courses.length }),
      ),
      http.post('*/study-plans/sp-1/courses', async ({ request }) => {
        const body = (await request.json()) as {
          cycle: number;
          code: string;
          name: string;
          credits: number;
        };
        const created = {
          id: 'course-new',
          ...body,
          createdAt: '2026-05-10T10:00:00.000Z',
        };
        courses.push(created);
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    renderWithProviders(<CoursesPage studyPlanId="sp-1" />, {
      permissions: ALL_ACADEMIC_PERMISSIONS,
    });

    const registerBtns = await screen.findAllByRole('button', { name: /Registrar curso/i });
    await user.click(registerBtns[0]!);

    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Ciclo'), '1');
    await user.type(within(dialog).getByLabelText('Créditos'), '4');
    await user.type(within(dialog).getByLabelText('Código'), 'SI-101');
    await user.type(within(dialog).getByLabelText('Nombre del curso'), 'Algoritmos');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar curso' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('SI-101')).toBeInTheDocument();
    expect(screen.getByText('Algoritmos')).toBeInTheDocument();
  });
});
