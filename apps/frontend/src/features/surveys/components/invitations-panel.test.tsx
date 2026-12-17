import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { InvitationsPanel } from './InvitationsPanel';

const INVITATION_PERMISSIONS = [
  { code: 'encuesta.ver', scope: 'GLOBAL' as const },
  { code: 'invitacion.enviar', scope: 'GLOBAL' as const },
  { code: 'invitacion.reenviar', scope: 'GLOBAL' as const },
  { code: 'invitacion.revocar', scope: 'GLOBAL' as const },
];

const READ_ONLY_PERMISSIONS = [{ code: 'encuesta.ver', scope: 'GLOBAL' as const }];

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function makeInvitation(
  id: string,
  fullName: string,
  status: 'PENDING' | 'SENT' | 'ANSWERED' | 'EXPIRED' | 'REVOKED',
) {
  return {
    id,
    surveyId: 'survey-1',
    listMemberId: `mem-${id}`,
    fullName,
    status,
    expiresAt: '2026-12-08T10:00:00.000Z',
    sentAt: status === 'PENDING' ? null : '2026-12-01T10:00:00.000Z',
    sendCount: status === 'PENDING' ? 0 : 1,
    answeredAt: status === 'ANSWERED' ? '2026-12-02T10:00:00.000Z' : null,
    revokedAt: status === 'REVOKED' ? '2026-12-02T10:00:00.000Z' : null,
  };
}

describe('InvitationsPanel (HU-036, T-036-28, CA4)', () => {
  it('shows the status of each invitation', async () => {
    server.use(
      http.get('*/surveys/survey-1/invitations', () =>
        HttpResponse.json(
          {
            items: [
              makeInvitation('1', 'Ana Pendiente', 'PENDING'),
              makeInvitation('2', 'Luis Enviado', 'SENT'),
              makeInvitation('3', 'Rosa Expirada', 'EXPIRED'),
              makeInvitation('4', 'Carlos Respondido', 'ANSWERED'),
              makeInvitation('5', 'Elena Revocada', 'REVOKED'),
            ],
            total: 5,
            page: 1,
            pageSize: 20,
          },
          { status: 200 },
        ),
      ),
    );

    renderWithProviders(<InvitationsPanel surveyId="survey-1" surveyStatus="PUBLISHED" />, {
      permissions: INVITATION_PERMISSIONS,
    });

    expect(await screen.findByText('Ana Pendiente')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Pendiente' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Enviada' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Expirada' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Respondida' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Revocada' })).toBeInTheDocument();
  });

  it('renders loading, empty and error states', async () => {
    const gate = createGate();
    server.use(
      http.get('*/surveys/survey-1/invitations', async () => {
        await gate.promise;
        return HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }, { status: 200 });
      }),
    );

    renderWithProviders(<InvitationsPanel surveyId="survey-1" surveyStatus="PUBLISHED" />, {
      permissions: INVITATION_PERMISSIONS,
    });

    expect((await screen.findAllByText('Cargando invitaciones…')).length).toBeGreaterThanOrEqual(1);
    gate.release();

    expect(await screen.findByText('Aún no hay invitaciones')).toBeInTheDocument();

    server.use(
      http.get('*/surveys/survey-1/invitations', () =>
        HttpResponse.json({ code: 'INTERNAL_ERROR', message: 'Fallo temporal' }, { status: 500 }),
      ),
    );

    renderWithProviders(<InvitationsPanel surveyId="survey-1" surveyStatus="PUBLISHED" />, {
      permissions: INVITATION_PERMISSIONS,
    });

    expect(await screen.findByText('No se pudieron cargar las invitaciones')).toBeInTheDocument();
  });

  it('hides actions without permission', async () => {
    server.use(
      http.get('*/surveys/survey-1/invitations', () =>
        HttpResponse.json(
          { items: [makeInvitation('1', 'Ana Torres', 'SENT')], total: 1, page: 1, pageSize: 20 },
          { status: 200 },
        ),
      ),
    );

    renderWithProviders(<InvitationsPanel surveyId="survey-1" surveyStatus="PUBLISHED" />, {
      permissions: READ_ONLY_PERMISSIONS,
    });

    expect(await screen.findByText('Ana Torres')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Enviar invitaciones/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Reenviar a pendientes/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Revocar/i })).not.toBeInTheDocument();
  });

  it('a double click sends a single request and the button stays disabled until the request settles', async () => {
    const user = userEvent.setup();
    const gate = createGate();
    let postCalls = 0;

    server.use(
      http.get('*/surveys/survey-1/invitations', () =>
        HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 }, { status: 200 }),
      ),
      http.post('*/surveys/survey-1/invitations', async () => {
        postCalls += 1;
        await gate.promise;
        return HttpResponse.json(
          { created: 3, skippedExisting: 0, withoutEmail: 1, failed: 0, rotated: 0, skipped: 0 },
          { status: 200 },
        );
      }),
    );

    renderWithProviders(<InvitationsPanel surveyId="survey-1" surveyStatus="PUBLISHED" />, {
      permissions: INVITATION_PERMISSIONS,
    });

    await screen.findByText('Aún no hay invitaciones');
    const sendBtn = screen.getByRole('button', { name: /Enviar invitaciones/i });
    await user.dblClick(sendBtn);

    await waitFor(() => expect(sendBtn).toBeDisabled());
    expect(postCalls).toBe(1);

    gate.release();
    await waitFor(() => expect(sendBtn).toBeEnabled());
    expect(screen.getByText('Resultado del envío de invitaciones')).toBeInTheDocument();
    expect(screen.getByText(/Creadas: 3/)).toBeInTheDocument();
    expect(screen.getByText(/Sin correo: 1/)).toBeInTheDocument();
  });

  it('confirms before revoking', async () => {
    const user = userEvent.setup();
    let revokeCalls = 0;

    server.use(
      http.get('*/surveys/survey-1/invitations', () =>
        HttpResponse.json(
          { items: [makeInvitation('1', 'Ana Torres', 'SENT')], total: 1, page: 1, pageSize: 20 },
          { status: 200 },
        ),
      ),
      http.post('*/invitations/1/revoke', () => {
        revokeCalls += 1;
        return HttpResponse.json(makeInvitation('1', 'Ana Torres', 'REVOKED'), { status: 200 });
      }),
    );

    renderWithProviders(<InvitationsPanel surveyId="survey-1" surveyStatus="PUBLISHED" />, {
      permissions: INVITATION_PERMISSIONS,
    });

    await screen.findByText('Ana Torres');
    await user.click(screen.getByRole('button', { name: /Revocar/i }));

    expect(revokeCalls).toBe(0);
    expect(screen.getByText('Revocar invitación')).toBeInTheDocument();

    const confirmButtons = screen.getAllByRole('button', { name: 'Revocar' });
    await user.click(confirmButtons[confirmButtons.length - 1]!);

    await waitFor(() => expect(revokeCalls).toBe(1));
  });

  it('shows response date below status when answeredAt is present and status is not ANSWERED', async () => {
    server.use(
      http.get('*/surveys/survey-1/invitations', () =>
        HttpResponse.json(
          {
            items: [
              {
                ...makeInvitation('1', 'Elena Ríos', 'SENT'),
                answeredAt: '2026-12-03T15:00:00.000Z',
              },
            ],
            total: 1,
            page: 1,
            pageSize: 20,
          },
          { status: 200 },
        ),
      ),
    );

    renderWithProviders(<InvitationsPanel surveyId="survey-1" surveyStatus="PUBLISHED" />, {
      permissions: INVITATION_PERMISSIONS,
    });

    expect(await screen.findByText('Elena Ríos')).toBeInTheDocument();
    expect(screen.getByText('Respondió el 03/12/2026')).toBeInTheDocument();
  });
});
