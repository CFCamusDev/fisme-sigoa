import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { EMPLOYER_LIST_MEMBER, GRADUATE_LIST_MEMBER } from '../test/stakeholder-lists-fixtures';
import { StakeholderListMembersTable } from './stakeholder-list-members-table';

const MISSING_DNI_MEMBER = {
  ...EMPLOYER_LIST_MEMBER,
  representativeDni: null,
  missingRepresentativeDni: true,
};

describe('StakeholderListMembersTable (HU-091, T-091-17)', () => {
  it('flags missing representative dni and shows Completar DNI only with permission', () => {
    renderWithProviders(
      <StakeholderListMembersTable
        listId="list-emp-2027"
        type="EMPLOYER"
        year={2027}
        members={[MISSING_DNI_MEMBER]}
      />,
      {
        withRouter: false,
        permissions: [
          { code: 'constituyente.ver', scope: 'GLOBAL' },
          { code: 'constituyente.editar', scope: 'GLOBAL' },
        ],
      },
    );

    expect(screen.getByText('Falta DNI del representante')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Completar DNI de Tech Amazonas SAC/i }),
    ).toBeInTheDocument();

    cleanup();

    renderWithProviders(
      <StakeholderListMembersTable
        listId="list-emp-2027"
        type="EMPLOYER"
        year={2027}
        members={[MISSING_DNI_MEMBER]}
      />,
      { withRouter: false, permissions: [{ code: 'constituyente.ver', scope: 'GLOBAL' }] },
    );
    expect(screen.getByText('Falta DNI del representante')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Completar DNI de Tech Amazonas SAC/i }),
    ).not.toBeInTheDocument();
  });

  it('completes representative dni via dialog, disables submit while pending with gate, and closes on success', async () => {
    const user = userEvent.setup();
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    let patchCalls = 0;

    server.use(
      http.patch('*/stakeholder-lists/:id/members/:memberId/representative', async () => {
        patchCalls += 1;
        await gate;
        return HttpResponse.json({
          ...EMPLOYER_LIST_MEMBER,
          representative: 'María Paredes',
          representativeDni: '70000002',
          missingRepresentativeDni: false,
        });
      }),
    );

    renderWithProviders(
      <StakeholderListMembersTable
        listId="list-emp-2027"
        type="EMPLOYER"
        year={2027}
        members={[MISSING_DNI_MEMBER]}
      />,
      { withRouter: false, permissions: [{ code: 'constituyente.editar', scope: 'GLOBAL' }] },
    );

    await user.click(screen.getByRole('button', { name: /Completar DNI de Tech Amazonas SAC/i }));
    const nameInput = screen.getByLabelText(/^Representante legal$/i);
    expect(nameInput).toHaveValue('Carlos Mendoza');
    await user.clear(nameInput);
    await user.type(nameInput, 'María Paredes');
    await user.type(screen.getByLabelText(/^DNI del representante legal$/i), '70000078');

    const saveButton = screen.getByRole('button', { name: /Guardar/i });
    await user.click(saveButton);
    await waitFor(() => expect(saveButton).toBeDisabled());
    expect(patchCalls).toBe(1);

    releaseGate();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('shows 409 conflict under the dni input without closing the dialog', async () => {
    const user = userEvent.setup();

    server.use(
      http.patch('*/stakeholder-lists/:id/members/:memberId/representative', () =>
        HttpResponse.json(
          {
            error: {
              code: 'CONFLICT',
              message: 'Este DNI ya está registrado para otro miembro de la lista.',
              details: [
                {
                  path: 'representativeDni',
                  message: 'Este DNI ya está registrado para otro miembro de la lista.',
                },
              ],
            },
          },
          { status: 409 },
        ),
      ),
    );

    renderWithProviders(
      <StakeholderListMembersTable
        listId="list-emp-2027"
        type="EMPLOYER"
        year={2027}
        members={[MISSING_DNI_MEMBER]}
      />,
      { withRouter: false, permissions: [{ code: 'constituyente.editar', scope: 'GLOBAL' }] },
    );

    await user.click(screen.getByRole('button', { name: /Completar DNI de Tech Amazonas SAC/i }));
    await user.type(screen.getByLabelText(/^DNI del representante legal$/i), '70000001');
    await user.click(screen.getByRole('button', { name: /Guardar/i }));

    expect(
      await screen.findByText(/Este DNI ya está registrado para otro miembro de la lista/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('shows the dni under the representative', () => {
    renderWithProviders(
      <StakeholderListMembersTable
        listId="list-emp-2027"
        type="EMPLOYER"
        year={2027}
        members={[EMPLOYER_LIST_MEMBER]}
      />,
      { withRouter: false, permissions: [{ code: 'constituyente.ver', scope: 'GLOBAL' }] },
    );

    expect(screen.getByText('Carlos Mendoza')).toBeInTheDocument();
    expect(screen.getByText('DNI 12345678')).toBeInTheDocument();
    expect(screen.queryByText('Falta DNI del representante')).not.toBeInTheDocument();
  });

  it('shows the missing dni badge when null', () => {
    renderWithProviders(
      <StakeholderListMembersTable
        listId="list-emp-2027"
        type="EMPLOYER"
        year={2027}
        members={[MISSING_DNI_MEMBER]}
      />,
      { withRouter: false, permissions: [{ code: 'constituyente.ver', scope: 'GLOBAL' }] },
    );

    expect(screen.getByText('Falta DNI del representante')).toBeInTheDocument();
    expect(screen.queryByText(/^DNI /)).not.toBeInTheDocument();
  });

  it('does not show dni in other list types', () => {
    renderWithProviders(
      <StakeholderListMembersTable
        listId="list-grad-2027"
        type="GRADUATE"
        year={2027}
        members={[{ ...GRADUATE_LIST_MEMBER, representativeDni: '12345678' }]}
      />,
      { withRouter: false, permissions: [{ code: 'constituyente.ver', scope: 'GLOBAL' }] },
    );

    expect(screen.getByText('Ana Lucia Torres')).toBeInTheDocument();
    expect(screen.queryByText(/DNI 12345678/)).not.toBeInTheDocument();
  });
});
