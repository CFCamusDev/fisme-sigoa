import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { AssignTeacherForm } from './assign-teacher-form';

const OFFERING = {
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

const TEACHERS = [
  { id: 'teacher-1', fullName: 'Ana Torres' },
  { id: 'teacher-2', fullName: 'Carlos Mendoza' },
];

describe('AssignTeacherForm', () => {
  it('submits selected teacher and shows server error when provided', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    renderWithProviders(
      <AssignTeacherForm
        offering={OFFERING}
        teachers={TEACHERS}
        isSubmitting={false}
        serverError="El usuario seleccionado no es un docente activo."
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    expect(
      screen.getByText('El usuario seleccionado no es un docente activo.'),
    ).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Docente'), 'teacher-1');
    await user.click(screen.getByRole('button', { name: 'Guardar asignación' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        teacherId: 'teacher-1',
      }),
    );
  });
});
