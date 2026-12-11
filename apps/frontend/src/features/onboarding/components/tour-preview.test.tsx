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
