import type { EnrollmentDto, EnrollmentListResponseDto } from '@sigoa/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { EnrollmentsTable } from './enrollments-table';

const ACTIVE_ENROLLMENT: EnrollmentDto = {
  id: 'enr-1',
  courseOfferingId: 'off-1',
  status: 'ACTIVE',
  suggestedNotEvaluatedReason: null,
  student: {
    id: 'stu-1',
    code: '20260001',
    fullName: 'Estudiante 1 Prueba',
  },
  updatedAt: '2026-12-10T10:00:00.000Z',
};

const DISABLED_ENROLLMENT: EnrollmentDto = {
  ...ACTIVE_ENROLLMENT,
  id: 'enr-2',
  status: 'DISABLED',
  suggestedNotEvaluatedReason: 'DISABLED',
  student: {
    id: 'stu-2',
    code: '20260002',
    fullName: 'Estudiante 2 Prueba',
  },
};

const DATA: EnrollmentListResponseDto = {
  offering: {
    id: 'off-1',
    group: 'A',
    course: { id: 'c-1', code: 'IS-101', name: 'Algoritmos', cycle: 1, credits: 4 },
    semester: { id: 'sem-1', code: '2026-2' },
    teacher: null,
    updatedAt: '2026-12-10T10:00:00.000Z',
  },
  items: [ACTIVE_ENROLLMENT, DISABLED_ENROLLMENT],
  total: 2,
  page: 1,
  pageSize: 20,
};

describe('EnrollmentsTable (HU-096, T-096-39)', () => {
  it('asks for confirmation naming the student and the consequence', async () => {
    const user = userEvent.setup();
    const onChangeStatus = vi.fn();

    renderWithProviders(
      <EnrollmentsTable
        data={DATA}
        pendingEnrollmentId={null}
        onPageChange={vi.fn()}
        onChangeStatus={onChangeStatus}
      />,
      { permissions: [{ code: 'academico.editar', scope: 'GLOBAL' }], withRouter: false },
    );

    await user.click(screen.getByRole('button', { name: /Inhabilitar a Estudiante 1 Prueba/i }));

    expect(
      screen.getByRole('heading', { name: /Inhabilitar a Estudiante 1 Prueba\?/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Sus mediciones pendientes pasarán a «No evaluado – inhabilitado» y no podrá recibir puntajes/i,
      ),
    ).toBeInTheDocument();
    expect(onChangeStatus).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Inhabilitar' }));

    await waitFor(() => expect(onChangeStatus).toHaveBeenCalledWith(ACTIVE_ENROLLMENT, 'DISABLED'));
  });

  it('does not change the status when cancelling', async () => {
    const user = userEvent.setup();
    const onChangeStatus = vi.fn();

    renderWithProviders(
      <EnrollmentsTable
        data={DATA}
        pendingEnrollmentId={null}
        onPageChange={vi.fn()}
        onChangeStatus={onChangeStatus}
      />,
      { permissions: [{ code: 'academico.editar', scope: 'GLOBAL' }], withRouter: false },
    );

    await user.click(screen.getByRole('button', { name: /Inhabilitar a Estudiante 1 Prueba/i }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onChangeStatus).not.toHaveBeenCalled();
  });

  it('does not ask to enable', async () => {
    const user = userEvent.setup();
    const onChangeStatus = vi.fn();

    renderWithProviders(
      <EnrollmentsTable
        data={DATA}
        pendingEnrollmentId={null}
        onPageChange={vi.fn()}
        onChangeStatus={onChangeStatus}
      />,
      { permissions: [{ code: 'academico.editar', scope: 'GLOBAL' }], withRouter: false },
    );

    await user.click(screen.getByRole('button', { name: /Habilitar a Estudiante 2 Prueba/i }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onChangeStatus).toHaveBeenCalledWith(DISABLED_ENROLLMENT, 'ACTIVE');
  });
});
