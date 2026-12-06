import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { CourseForm } from './course-form';

describe('CourseForm', () => {
  it('validates required fields before sending', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    renderWithProviders(
      <CourseForm isSubmitting={false} serverError={null} onCancel={vi.fn()} onSubmit={onSubmit} />,
    );

    await user.click(await screen.findByRole('button', { name: 'Guardar curso' }));

    expect(await screen.findByText(/Indica el ciclo del curso/i)).toBeInTheDocument();
    expect(screen.getByText(/Indica los créditos del curso/i)).toBeInTheDocument();
    expect(screen.getByText(/El código del curso es obligatorio/i)).toBeInTheDocument();
    expect(screen.getByText(/El nombre del curso es obligatorio/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('registers a course and normalizes the code to uppercase', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    renderWithProviders(
      <CourseForm isSubmitting={false} serverError={null} onCancel={vi.fn()} onSubmit={onSubmit} />,
    );

    await user.type(await screen.findByLabelText('Ciclo'), '1');
    await user.type(screen.getByLabelText('Créditos'), '4');
    await user.type(screen.getByLabelText('Código'), 'si-101');
    await user.type(screen.getByLabelText('Nombre del curso'), 'Algoritmos');
    await user.click(screen.getByRole('button', { name: 'Guardar curso' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
      }),
    );
  });

  it('shows the duplicated code error', async () => {
    renderWithProviders(
      <CourseForm
        isSubmitting={false}
        serverError="Ya existe un curso registrado con el código SI-101 en este plan de estudios."
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
      />,
    );

    expect(
      await screen.findByText(
        /Ya existe un curso registrado con el código SI-101 en este plan de estudios/i,
      ),
    ).toBeInTheDocument();
  });
});
