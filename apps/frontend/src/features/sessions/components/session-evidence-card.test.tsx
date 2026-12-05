import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders as renderWithBase } from '@/test/render';
import { makeSessionEvidence } from '../test/sessions-fixtures';
import { SessionEvidenceCard } from './session-evidence-card';

const CAN_EDIT = [{ code: 'sesion.editar', scope: 'GLOBAL' as const }];

describe('SessionEvidenceCard (HU-093, T-093-20)', () => {
  it('shows the En acta badge, keeps Eliminar focusable with aria-disabled and does not trigger delete when frozen', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderWithBase(
      <ul>
        <SessionEvidenceCard evidence={makeSessionEvidence({ frozen: true })} onDelete={onDelete} />
      </ul>,
      { permissions: CAN_EDIT },
    );

    expect(await screen.findByText('En acta')).toBeInTheDocument();
    const button = await screen.findByRole('button', { name: 'Eliminar evidencia grupo.jpg' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(
      'La evidencia forma parte de un acta en revisión o firmada',
    );

    button.focus();
    expect(button).toHaveFocus();
    await user.click(button);
    await user.keyboard('{Enter}');

    expect(onDelete).not.toHaveBeenCalled();
  });

  it('calls onDelete when the evidence is not frozen', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    const evidence = makeSessionEvidence({ frozen: false });
    renderWithBase(
      <ul>
        <SessionEvidenceCard evidence={evidence} onDelete={onDelete} />
      </ul>,
      { permissions: CAN_EDIT },
    );

    const button = await screen.findByRole('button', { name: 'Eliminar evidencia grupo.jpg' });
    expect(screen.queryByText('En acta')).not.toBeInTheDocument();
    await user.click(button);
    expect(onDelete).toHaveBeenCalledWith(evidence);
  });
});
