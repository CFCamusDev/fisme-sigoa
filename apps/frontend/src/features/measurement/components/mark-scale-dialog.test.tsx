import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-error';
import { renderWithProviders } from '@/test/render';
import { MarkScaleDialog } from './mark-scale-dialog';

describe('MarkScaleDialog', () => {
  it('adds a level and saves the scale', async () => {
    const user = userEvent.setup();
    const onSubmitScale = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();

    renderWithProviders(
      <MarkScaleDialog
        open
        onOpenChange={onOpenChange}
        initialScale={['I']}
        onSubmitScale={onSubmitScale}
      />,
    );

    await user.click(await screen.findByRole('button', { name: /Agregar etiqueta/i }));
    const secondInput = screen.getByLabelText('Etiqueta 2');
    await user.type(secondInput, 'R');

    await user.click(screen.getByRole('button', { name: /Guardar escala/i }));

    await waitFor(() => expect(onSubmitScale).toHaveBeenCalledWith(['I', 'R']));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('shows the conflict when removing a mark in use', async () => {
    const user = userEvent.setup();
    const onSubmitScale = vi.fn().mockRejectedValue(
      new ApiError({
        code: 'CONFLICT',
        message: 'No se puede eliminar la marca «R» porque está asignada.',
        status: 409,
      }),
    );

    renderWithProviders(
      <MarkScaleDialog
        open
        onOpenChange={vi.fn()}
        initialScale={['I', 'R']}
        onSubmitScale={onSubmitScale}
      />,
    );

    await user.click(await screen.findByRole('button', { name: /Quitar etiqueta 2/i }));
    await user.click(screen.getByRole('button', { name: /Guardar escala/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se puede eliminar la marca «R» porque está asignada.',
    );
  });

  it('validates empty and duplicated labels', async () => {
    const user = userEvent.setup();
    const onSubmitScale = vi.fn();

    renderWithProviders(
      <MarkScaleDialog
        open
        onOpenChange={vi.fn()}
        initialScale={['Introduce']}
        onSubmitScale={onSubmitScale}
      />,
    );

    await user.click(await screen.findByRole('button', { name: /Agregar etiqueta/i }));
    await user.type(screen.getByLabelText('Etiqueta 2'), 'introduce');
    await user.click(screen.getByRole('button', { name: /Guardar escala/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/duplicada/i);
    expect(onSubmitScale).not.toHaveBeenCalled();
  });
});
