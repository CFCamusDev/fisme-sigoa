import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { GLOSSARY } from '../content/glossary';
import { GlossaryDialog } from './glossary-dialog';
import { HelpMenu } from './help-menu';

const GRANTS = [{ code: 'ejecucion.ver', scope: 'GLOBAL' }] as const;

describe('GlossaryDialog', () => {
  it('lists every term and focuses the search field', async () => {
    renderWithProviders(<GlossaryDialog open onOpenChange={vi.fn()} />, { permissions: GRANTS });

    const dialog = await screen.findByRole('dialog', { name: 'Glosario' });
    const search = within(dialog).getByRole('searchbox', { name: 'Buscar término' });
    await waitFor(() => expect(search).toHaveFocus());
    expect(within(dialog).getAllByRole('heading', { level: 3 })).toHaveLength(GLOSSARY.length);
    expect(within(dialog).getByRole('status')).toHaveTextContent(`${GLOSSARY.length} términos`);
  });

  it('filters by term and alias ignoring accents', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GlossaryDialog open onOpenChange={vi.fn()} />, { permissions: GRANTS });

    const dialog = await screen.findByRole('dialog', { name: 'Glosario' });
    await user.type(within(dialog).getByRole('searchbox'), 'rubrica');

    const headings = within(dialog).getAllByRole('heading', { level: 3 });
    expect(headings.map((heading) => heading.textContent)).toContain('Instrumento');
    expect(within(dialog).queryByRole('heading', { name: 'Acta' })).not.toBeInTheDocument();
  });

  it('shows a clear message when nothing matches', async () => {
    const user = userEvent.setup();
    renderWithProviders(<GlossaryDialog open onOpenChange={vi.fn()} />, { permissions: GRANTS });

    const dialog = await screen.findByRole('dialog', { name: 'Glosario' });
    await user.type(within(dialog).getByRole('searchbox'), 'zzzz');

    expect(within(dialog).getByText(/No encontramos ese término/)).toBeInTheDocument();
    expect(within(dialog).getByRole('status')).toHaveTextContent('0 términos');
  });

  it('navigates with the keyboard and closes with Escape', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderWithProviders(<GlossaryDialog open onOpenChange={onOpenChange} />, {
      permissions: GRANTS,
    });

    const dialog = await screen.findByRole('dialog', { name: 'Glosario' });
    await waitFor(() => expect(within(dialog).getByRole('searchbox')).toHaveFocus());
    await user.tab();
    expect(within(dialog).getByRole('button', { name: 'Cerrar' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('opens from the help menu', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HelpMenu />, { permissions: GRANTS });

    await user.click(await screen.findByRole('button', { name: 'Menú de ayuda' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Glosario' }));

    expect(await screen.findByRole('dialog', { name: 'Glosario' })).toBeVisible();
  });
});
