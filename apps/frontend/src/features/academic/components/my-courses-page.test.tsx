import { screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { MyCoursesPage } from './my-courses-page';

const TEACHER_PERMISSIONS = [{ code: 'academico.ver', scope: 'OWN' as const }];

describe('MyCoursesPage', () => {
  it('shows the assigned course in My courses', async () => {
    const permissionsWithView = [
      ...TEACHER_PERMISSIONS,
      { code: 'instrumento.ver', scope: 'OWN' as const },
    ];
    const activePermissions = permissionsWithView;

    server.use(
      http.get('*/me/permissions', () => HttpResponse.json({ permissions: activePermissions })),
      http.get('*/my-courses', () =>
        HttpResponse.json({
          items: [
            {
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
              teacher: { id: 'teacher-1', fullName: 'Ana Torres' },
              updatedAt: '2026-08-01T10:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<MyCoursesPage />, { permissions: TEACHER_PERMISSIONS });

    expect(await screen.findByText('Gobierno de TI')).toBeInTheDocument();
    expect(screen.getByText('2026-II')).toBeInTheDocument();
  });

  it('shows the empty state to a teacher without courses', async () => {
    const permissionsWithView = [
      ...TEACHER_PERMISSIONS,
      { code: 'instrumento.ver', scope: 'OWN' as const },
    ];
    const activePermissions = permissionsWithView;

    server.use(
      http.get('*/me/permissions', () => HttpResponse.json({ permissions: activePermissions })),
      http.get('*/my-courses', () =>
        HttpResponse.json({
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<MyCoursesPage />, { permissions: TEACHER_PERMISSIONS });

    expect(await screen.findByText('Aún no tienes cursos asignados')).toBeInTheDocument();
  });

  it('explains the section is for assigned teachers when nobody assigned courses', async () => {
    server.use(
      http.get('*/my-courses', () =>
        HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }),
      ),
    );

    // Un Administrador, Miembro, Presidente o Director con `academico.ver` global ve el menú pero no tiene cursos.
    renderWithProviders(<MyCoursesPage />, {
      permissions: [{ code: 'academico.ver', scope: 'GLOBAL' as const }],
    });

    expect(await screen.findByText('Aún no tienes cursos asignados')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Esta sección es para docentes con cursos asignados. Los cursos los asigna el Administrador en Cursos del semestre.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/eres docente responsable/i)).not.toBeInTheDocument();
  });

  it('links each row to its instruments and hides the link without instrumento.ver', async () => {
    const permissionsWithView = [
      ...TEACHER_PERMISSIONS,
      { code: 'instrumento.ver', scope: 'OWN' as const },
    ];
    let activePermissions = permissionsWithView;

    server.use(
      http.get('*/me/permissions', () => HttpResponse.json({ permissions: activePermissions })),
      http.get('*/my-courses', () =>
        HttpResponse.json({
          items: [
            {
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
              teacher: { id: 'teacher-1', fullName: 'Ana Torres' },
              updatedAt: '2026-08-01T10:00:00.000Z',
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    const { unmount } = renderWithProviders(<MyCoursesPage />, {
      permissions: permissionsWithView,
    });

    const link = await screen.findByRole('link', { name: /Instrumentos/i });
    expect(link).toHaveAttribute('href', '/cursos-semestre/off-1/instrumentos');
    unmount();

    activePermissions = TEACHER_PERMISSIONS;
    renderWithProviders(<MyCoursesPage />, { permissions: TEACHER_PERMISSIONS });
    expect(await screen.findByText('Gobierno de TI')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Instrumentos/i })).not.toBeInTheDocument();
  });

  it('marks the instruments link of the first row only (HU-095, T-095-30)', async () => {
    const item = (id: string, name: string) => ({
      id,
      course: { id: `course-${id}`, code: `SI-${id}`, name, cycle: 6, credits: 4 },
      semester: { id: 'sem-1', code: '2026-II' },
      group: 'A',
      teacher: { id: 'teacher-1', fullName: 'Ana Torres' },
      updatedAt: '2026-08-01T10:00:00.000Z',
    });
    server.use(
      http.get('*/my-courses', () =>
        HttpResponse.json({
          items: [item('1', 'Gobierno de TI'), item('2', 'Auditoría de TI')],
          total: 2,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    const permissions = [
      ...TEACHER_PERMISSIONS,
      { code: 'instrumento.ver', scope: 'OWN' as const },
    ];
    renderWithProviders(<MyCoursesPage />, { permissions });

    await screen.findByText('Gobierno de TI');
    const links = await screen.findAllByRole('link', { name: /Instrumentos/ });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('data-tour', 'page:my-courses-instruments-button');
    expect(links[1]).not.toHaveAttribute('data-tour');
  });
});
