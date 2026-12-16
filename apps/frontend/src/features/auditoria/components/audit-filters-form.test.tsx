import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { AuditFiltersForm } from './audit-filters-form';

describe('AuditFiltersForm (HU-096, T-096-46)', () => {
  it('filters by user name and entity type in spanish', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();

    server.use(
      http.get('*/auditoria/actores', () =>
        HttpResponse.json({
          items: [
            { id: 'system', name: 'Sistema' },
            { id: 'user-1', name: 'Carlos Pérez Gómez' },
          ],
        }),
      ),
    );

    renderWithProviders(<AuditFiltersForm onApply={onApply} onClear={vi.fn()} />);

    const actorInput = await screen.findByRole('combobox', { name: 'Usuario' });
    await user.click(actorInput);
    await user.click(await screen.findByRole('option', { name: 'Carlos Pérez Gómez' }));

    await user.selectOptions(screen.getByLabelText('Entidad'), 'Parameter');
    await user.click(screen.getByRole('button', { name: 'Filtrar' }));

    await waitFor(() =>
      expect(onApply).toHaveBeenCalledWith({
        actor: 'user-1',
        entity: 'Parameter',
        action: '',
        from: '',
        to: '',
      }),
    );
  });

  it('keeps the actor id in the url', async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();

    server.use(
      http.get('*/auditoria/actores', () =>
        HttpResponse.json({
          items: [{ id: 'system', name: 'Sistema' }],
        }),
      ),
    );

    renderWithProviders(
      <AuditFiltersForm
        initialActor="user-missing-123456"
        resolvedActorName="María Torres"
        onApply={onApply}
        onClear={vi.fn()}
      />,
    );

    expect(await screen.findByRole('combobox', { name: 'Usuario' })).toHaveValue('María Torres');
    await user.click(screen.getByRole('button', { name: 'Filtrar' }));

    await waitFor(() =>
      expect(onApply).toHaveBeenCalledWith({
        actor: 'user-missing-123456',
        entity: '',
        action: '',
        from: '',
        to: '',
      }),
    );
  });

  it('shows loading, empty and error states of the user selector', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let mode: 'loading' | 'empty' | 'error' = 'loading';

    server.use(
      http.get('*/auditoria/actores', async () => {
        if (mode === 'loading') {
          await gate;
          return HttpResponse.json({ items: [] });
        }
        if (mode === 'error') {
          return HttpResponse.json({ message: 'Error' }, { status: 500 });
        }
        return HttpResponse.json({ items: [] });
      }),
    );

    renderWithProviders(<AuditFiltersForm onApply={vi.fn()} onClear={vi.fn()} />);

    const actorInput = await screen.findByRole('combobox', { name: 'Usuario' });
    await user.click(actorInput);
    expect(await screen.findByText('Cargando usuarios…')).toBeInTheDocument();

    mode = 'empty';
    release();
    expect(await screen.findByText('Sin coincidencias')).toBeInTheDocument();

    mode = 'error';
    await user.type(actorInput, 'xyz');
    expect(await screen.findByText('No se pudieron cargar los usuarios.')).toBeInTheDocument();
  });
});
