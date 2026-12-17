import { ENROLLMENT_IMPORT_XLSX_MIME } from '@sigoa/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { EnrollmentsPage } from './enrollments-page';

const VIEW_ONLY_PERMISSIONS = [{ code: 'academico.ver', scope: 'GLOBAL' as const }];
const FULL_PERMISSIONS = [
  { code: 'academico.ver', scope: 'GLOBAL' as const },
  { code: 'academico.editar', scope: 'GLOBAL' as const },
  { code: 'academico.importar', scope: 'GLOBAL' as const },
];

const SAMPLE_OFFERING = {
  id: 'off-1',
  course: { id: 'c-1', code: 'SI-101', name: 'Algoritmos', cycle: 1, credits: 4 },
  semester: { id: 'sem-1', code: '2026-II' },
  group: 'A',
  teacher: { id: 'usr-1', fullName: 'Ana Torres' },
  updatedAt: '2026-08-01T10:00:00.000Z',
};

const ACTIVE_ENROLLMENT = {
  id: 'enr-1',
  courseOfferingId: 'off-1',
  student: { id: 'stu-1', code: 'TST-0001', fullName: 'Estudiante 1 Prueba' },
  status: 'ACTIVE' as const,
  suggestedNotEvaluatedReason: null,
  updatedAt: '2026-08-01T10:00:00.000Z',
};

describe('EnrollmentsPage', () => {
  it('shows loading, empty, and error states with retry', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;

    server.use(
      http.get('*/course-offerings/off-1/enrollments', async () => {
        calls += 1;
        if (calls === 1) {
          await gate;
          return HttpResponse.json({ message: 'Error de prueba' }, { status: 500 });
        }
        return HttpResponse.json({
          offering: SAMPLE_OFFERING,
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        });
      }),
    );

    renderWithProviders(<EnrollmentsPage offeringId="off-1" />, {
      permissions: VIEW_ONLY_PERMISSIONS,
    });

    const loadingStatus = await screen.findByRole('status');
    expect(loadingStatus).toHaveTextContent('Cargando estudiantes matriculados…');
    release();

    await screen.findByText(/problema del servidor/i);
    await user.click(screen.getByRole('button', { name: /Reintentar/i }));

    expect(
      await screen.findByText('Aún no hay estudiantes matriculados en este curso'),
    ).toBeInTheDocument();
  });

  it('hides edit and import actions for view-only users and renders list without personal data', async () => {
    server.use(
      http.get('*/course-offerings/off-1/enrollments', () =>
        HttpResponse.json({
          offering: SAMPLE_OFFERING,
          items: [ACTIVE_ENROLLMENT],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    renderWithProviders(<EnrollmentsPage offeringId="off-1" />, {
      permissions: VIEW_ONLY_PERMISSIONS,
    });

    expect(await screen.findByText('Estudiante 1 Prueba')).toBeInTheDocument();
    expect(screen.getByText('TST-0001')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importar matrícula/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Descargar plantilla/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Registrar estudiante/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Inhabilitar/i })).not.toBeInTheDocument();
  });

  it('shows the preview and confirms the import with in-flight button disabled', async () => {
    const user = userEvent.setup();
    let confirmCount = 0;
    let releaseConfirm!: () => void;
    const confirmGate = new Promise<void>((resolve) => {
      releaseConfirm = resolve;
    });

    server.use(
      http.get('*/course-offerings/off-1/enrollments', () =>
        HttpResponse.json({
          offering: SAMPLE_OFFERING,
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/course-offerings/off-1/enrollments/import', async ({ request }) => {
        const url = new URL(request.url);
        const mode = url.searchParams.get('mode');
        if (mode === 'confirm') {
          confirmCount += 1;
          await confirmGate;
          return HttpResponse.json(
            {
              mode: 'confirm',
              rows: [
                {
                  rowNumber: 2,
                  code: 'TST-0001',
                  fullName: 'Estudiante 1 Prueba',
                  status: 'VALID',
                  studentOrigin: 'REUSED',
                  errors: [],
                },
              ],
              validCount: 1,
              invalidCount: 0,
              importedCount: 1,
              createdStudentsCount: 0,
              reusedStudentsCount: 1,
            },
            { status: 201 },
          );
        }

        return HttpResponse.json({
          mode: 'preview',
          rows: [
            {
              rowNumber: 2,
              code: 'TST-0001',
              fullName: 'Estudiante 1 Prueba',
              status: 'VALID',
              studentOrigin: 'REUSED',
              errors: [],
            },
          ],
          validCount: 1,
          invalidCount: 0,
          importedCount: 0,
          createdStudentsCount: 0,
          reusedStudentsCount: 1,
        });
      }),
    );

    renderWithProviders(<EnrollmentsPage offeringId="off-1" />, { permissions: FULL_PERMISSIONS });

    await user.click(await screen.findByRole('button', { name: /Importar matrícula/i }));
    const dialog = await screen.findByRole('dialog');

    const fileInput = within(dialog).getByLabelText(/Archivo Excel/i);
    const file = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], 'matricula.xlsx', {
      type: ENROLLMENT_IMPORT_XLSX_MIME,
    });
    await user.upload(fileInput, file);

    expect(await within(dialog).findByText('Existente (reutilizado)')).toBeInTheDocument();

    const confirmBtn = within(dialog).getByRole('button', { name: /Confirmar importación \(1\)/i });
    await user.dblClick(confirmBtn);

    await waitFor(() => expect(confirmBtn).toBeDisabled());
    expect(confirmCount).toBe(1);

    releaseConfirm();
    expect(
      await within(dialog).findByText(/Se matricularon 1 estudiante\(s\)/i),
    ).toBeInTheDocument();
  });

  it('marks the student as disabled and back to active with in-flight lock', async () => {
    const user = userEvent.setup();
    let currentStatus: 'ACTIVE' | 'DISABLED' = 'ACTIVE';
    let patchCount = 0;
    let releasePatch!: () => void;
    const patchGate = new Promise<void>((resolve) => {
      releasePatch = resolve;
    });

    server.use(
      http.get('*/course-offerings/off-1/enrollments', () =>
        HttpResponse.json({
          offering: SAMPLE_OFFERING,
          items: [
            {
              ...ACTIVE_ENROLLMENT,
              status: currentStatus,
              suggestedNotEvaluatedReason: currentStatus === 'DISABLED' ? 'DISABLED' : null,
            },
          ],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.patch('*/enrollments/enr-1/status', async ({ request }) => {
        patchCount += 1;
        const body = (await request.json()) as { status: 'ACTIVE' | 'DISABLED' };
        await patchGate;
        currentStatus = body.status;
        return HttpResponse.json({
          ...ACTIVE_ENROLLMENT,
          status: currentStatus,
          suggestedNotEvaluatedReason: currentStatus === 'DISABLED' ? 'DISABLED' : null,
        });
      }),
    );

    renderWithProviders(<EnrollmentsPage offeringId="off-1" />, { permissions: FULL_PERMISSIONS });

    const disableBtn = await screen.findByRole('button', {
      name: /Inhabilitar a Estudiante 1 Prueba/i,
    });
    await user.click(disableBtn);

    expect(
      screen.getByRole('heading', { name: /Inhabilitar a Estudiante 1 Prueba\?/i }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(patchCount).toBe(0);
    await waitFor(() => expect(disableBtn).toHaveFocus());

    await user.click(disableBtn);
    const confirmBtn = screen.getByRole('button', { name: 'Inhabilitar' });
    await user.dblClick(confirmBtn);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Inhabilitando…' })).toBeDisabled(),
    );
    expect(patchCount).toBe(1);

    releasePatch();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Inhabilitado')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: /Habilitar a Estudiante 1 Prueba/i }),
    ).toBeEnabled();
  });

  it('registers an individual student from the dialog form', async () => {
    const user = userEvent.setup();
    let items = [ACTIVE_ENROLLMENT];

    server.use(
      http.get('*/course-offerings/off-1/enrollments', () =>
        HttpResponse.json({
          offering: SAMPLE_OFFERING,
          items,
          total: items.length,
          page: 1,
          pageSize: 20,
        }),
      ),
      http.post('*/course-offerings/off-1/enrollments', async () => {
        const created = {
          id: 'enr-2',
          courseOfferingId: 'off-1',
          student: { id: 'stu-2', code: 'TST-0002', fullName: 'Estudiante 2 Prueba' },
          status: 'ACTIVE' as const,
          suggestedNotEvaluatedReason: null,
          updatedAt: '2026-08-02T10:00:00.000Z',
        };
        items = [...items, created];
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    renderWithProviders(<EnrollmentsPage offeringId="off-1" />, { permissions: FULL_PERMISSIONS });

    await user.click(await screen.findByRole('button', { name: /Registrar estudiante/i }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText('Código'), 'tst-0002');
    await user.type(within(dialog).getByLabelText('Apellidos y nombres'), 'Estudiante 2 Prueba');
    await user.click(within(dialog).getByRole('button', { name: 'Registrar estudiante' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Estudiante 2 Prueba')).toBeInTheDocument();
  });
});
