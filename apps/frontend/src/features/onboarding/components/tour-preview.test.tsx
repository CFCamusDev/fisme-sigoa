import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TourPreview } from './tour-preview';

describe('TourPreview (HU-095, T-095-33)', () => {
  it.each(['row-actions', 'columns'] as const)(
    'renders the example label without figures (%s)',
    (shape) => {
      const { container } = render(<TourPreview shape={shape} />);

      expect(container.textContent).toBe('Ejemplo');
      expect(container.textContent).not.toMatch(/\d/);
    },
  );

  it('renders the real column and button labels with empty cells', () => {
    const columns = [
      { key: 'direct', label: 'Logro directo' },
      { key: 'goal', label: 'Meta' },
    ];
    const actions = [
      { key: 'measure', label: 'Registrar medición' },
      { key: 'open', label: 'Abrir' },
    ];
    const { container, rerender } = render(<TourPreview shape="columns" columns={columns} />);

    expect(container.textContent).toBe('EjemploLogro directoMeta');
    expect(container.querySelectorAll('.bg-muted\\/60')).toHaveLength(columns.length * 2);

    rerender(<TourPreview shape="row-actions" actions={actions} />);
    expect(container.textContent).toBe('EjemploRegistrar mediciónAbrir');
    expect(container.textContent).not.toMatch(/\d/);
  });

  it('each item has its data-tour-item', () => {
    const { container, rerender } = render(
      <TourPreview
        shape="columns"
        columns={[
          { key: 'direct', label: 'Logro directo' },
          { key: 'goal', label: 'Meta' },
        ]}
      />,
    );
    expect(container.querySelector('[data-tour-item="direct"]')).toHaveTextContent('Logro directo');
    expect(container.querySelector('[data-tour-item="goal"]')).toHaveTextContent('Meta');

    rerender(
      <TourPreview shape="row-actions" actions={[{ key: 'board', label: 'Ver tablero' }]} />,
    );
    expect(container.querySelector('[data-tour-item="board"]')).toHaveTextContent('Ver tablero');
  });

  it('is aria-hidden inert and not clickable', () => {
    const { container } = render(<TourPreview shape="row-actions" />);
    const root = container.firstElementChild as HTMLElement;

    expect(root).toHaveAttribute('aria-hidden', 'true');
    expect(root).toHaveAttribute('inert');
    expect(root.className).toContain('pointer-events-none');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(root.querySelector('a, button, input, [tabindex]')).toBeNull();
  });

  it('is not a loading skeleton', () => {
    const { container } = render(<TourPreview shape="columns" />);
    const root = container.firstElementChild as HTMLElement;

    expect(root.innerHTML).not.toContain('animate-pulse');
    expect(root.className).toContain('border-dashed');
    expect(root.querySelector('[role="status"], [aria-busy]')).toBeNull();
  });
});
