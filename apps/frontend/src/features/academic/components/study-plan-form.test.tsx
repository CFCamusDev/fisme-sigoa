import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { StudyPlanForm } from './study-plan-form';

describe('StudyPlanForm', () => {
  it('validates the number and version', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    renderWithProviders(
      <StudyPlanForm
        isSubmitting={false}
        serverError={null}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'Registrar plan' }));

    expect(await screen.findByText(/Indica el número de currículo/i)).toBeInTheDocument();
    expect(screen.getByText(/Indica la versión del plan/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits with makeCurrent checked by default', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    renderWithProviders(
      <StudyPlanForm
        isSubmitting={false}
        serverError={null}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    const checkbox = await screen.findByRole('checkbox', { name: /Marcar como plan vigente/i });
    expect(checkbox).toBeChecked();

    await user.type(screen.getByLabelText('Número de currículo'), '4');
    await user.type(screen.getByLabelText('Versión'), '1');
    await user.click(await screen.findByRole('button', { name: 'Registrar plan' }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        curriculumNumber: 4,
        version: 1,
        makeCurrent: true,
      }),
    );
  });

  it('warns that the current plan becomes historical', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <StudyPlanForm
        isSubmitting={false}
        serverError={null}
        onCancel={vi.fn()}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(
      await screen.findByText('El plan vigente actual pasará a histórico.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: /Marcar como plan vigente/i }));
    expect(
      screen.queryByText('El plan vigente actual pasará a histórico.'),
    ).not.toBeInTheDocument();
  });

  it('focuses the first invalid field', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <StudyPlanForm
        isSubmitting={false}
        serverError={null}
        onCancel={vi.fn()}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await user.click(await screen.findByRole('button', { name: 'Registrar plan' }));

    await waitFor(() => {
      expect(screen.getByLabelText('Número de currículo')).toHaveFocus();
    });
  });
});
