import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { PERSON_STAKEHOLDER, VOIDED_STAKEHOLDER } from '../test/stakeholders-fixtures';
import { StakeholdersTable } from './stakeholders-table';

const FULL_PERMS = [
  { code: 'constituyente.ver', scope: 'GLOBAL' as const },
  { code: 'constituyente.editar', scope: 'GLOBAL' as const },
];

describe('StakeholdersTable «Ver ficha» action (HU-024, T-024-09)', () => {
  it('opens the detail of the clicked row, including voided stakeholders', async () => {
    const user = userEvent.setup();
    const onViewDetail = vi.fn();
    renderWithProviders(
      <StakeholdersTable
        items={[PERSON_STAKEHOLDER, VOIDED_STAKEHOLDER]}
        onEdit={vi.fn()}
        onVoid={vi.fn()}
        onViewDetail={onViewDetail}
      />,
      { withRouter: false, permissions: FULL_PERMS },
    );

    await user.click(screen.getByRole('button', { name: 'Ver ficha de Mario Vega' }));

    expect(onViewDetail).toHaveBeenCalledTimes(1);
    expect(onViewDetail).toHaveBeenCalledWith(VOIDED_STAKEHOLDER);
    expect(screen.getAllByRole('button', { name: /^ver ficha de/i })).toHaveLength(2);
  });

  it('hides the action when no handler is provided and keeps «Sin acciones» for voided rows', () => {
    renderWithProviders(
      <StakeholdersTable items={[VOIDED_STAKEHOLDER]} onEdit={vi.fn()} onVoid={vi.fn()} />,
      { withRouter: false, permissions: FULL_PERMS },
    );

    expect(screen.queryByRole('button', { name: /ver ficha/i })).not.toBeInTheDocument();
    expect(screen.getByText('Sin acciones')).toBeInTheDocument();
  });
});
