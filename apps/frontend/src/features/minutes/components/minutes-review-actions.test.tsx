import { StrictMode } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders as renderWithBase } from '@/test/render';
import { makeMinutes } from '../test/minutes-fixtures';
import { MinutesPage } from './minutes-page';

const CAN_REVIEW = [
  { code: 'acta.ver', scope: 'GLOBAL' as const },
  { code: 'acta.editar', scope: 'GLOBAL' as const },
  { code: 'acta.enviar_revision', scope: 'GLOBAL' as const },
];
const CAN_VIEW_ONLY = [{ code: 'acta.ver', scope: 'GLOBAL' as const }];

function renderPage(permissions: { code: string; scope: 'GLOBAL' }[], strict = false) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const ui = strict ? (
    <StrictMode>
      <MinutesPage sessionId="sess-1" />
    </StrictMode>
  ) : (
    <MinutesPage sessionId="sess-1" />
  );
  return renderWithBase(ui, { permissions, queryClient });
}

describe('MinutesReviewActions (HU-044, T-044-15, RF-044, RNF-036)', () => {
  it('submits the minutes for review and displays frozen signers (CA1)', async () => {
    const user = userEvent.setup();
    const draft = makeMinutes({ status: 'DRAFT' });
    const inReview = makeMinutes({
      status: 'IN_REVIEW',
      reviewSnapshot: {
        frozenAt: '2026-12-12T09:00:00.000Z',
        signers: [
          { fullName: 'Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' },
          { fullName: 'Carlos Vega', degree: 'Ing.', position: 'MEMBER' },
        ],
        evidences: [],
        omittedEvidenceCount: 0,
      },
    });

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(draft)),
      http.post('*/minutes/min-1/review', async () => {
        await gate;
        return HttpResponse.json(inReview);
      }),
    );

    renderPage(CAN_REVIEW);

    const submitButton = await screen.findByRole('button', { name: 'Enviar a revisión' });
    await user.click(submitButton);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Enviando a revisión…' })).toBeDisabled(),
    );
    release();

    expect(await screen.findByText('Firmantes congelados')).toBeInTheDocument();
    expect(screen.getByText('Dra. Ana Paredes')).toBeInTheDocument();
    expect(screen.getByText('Ing. Carlos Vega')).toBeInTheDocument();
    expect(screen.getByText('En revisión')).toBeInTheDocument();
  });

  it('returns the minutes to draft with a mandatory comment (CA2)', async () => {
    const user = userEvent.setup();
    const inReview = makeMinutes({
      status: 'IN_REVIEW',
      reviewSnapshot: {
        frozenAt: '2026-12-12T09:00:00.000Z',
        signers: [{ fullName: 'Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
        evidences: [],
        omittedEvidenceCount: 0,
      },
    });
    const returned = makeMinutes({
      status: 'DRAFT',
      reviewSnapshot: null,
      returnComment: 'Detallar el acuerdo 2',
    });

    let current = inReview;
    server.use(
      http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(current)),
      http.post('*/minutes/min-1/return', () => {
        current = returned;
        return HttpResponse.json(returned);
      }),
    );

    renderPage(CAN_REVIEW);

    await user.click(await screen.findByRole('button', { name: 'Devolver a Borrador' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar devolución' }));

    const textarea = screen.getByLabelText('Comentario de devolución');
    expect(textarea).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('El comentario de devolución es obligatorio')).toBeInTheDocument();

    await user.type(textarea, 'Detallar el acuerdo 2');
    await user.click(screen.getByRole('button', { name: 'Confirmar devolución' }));

    expect(await screen.findByText('Devuelta a Borrador')).toBeInTheDocument();
    expect(screen.getByText('Detallar el acuerdo 2')).toBeInTheDocument();
    expect(screen.getByText('Borrador')).toBeInTheDocument();
  });

  it('hides review actions when permissions are missing', async () => {
    const draft = makeMinutes({ status: 'DRAFT' });
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(draft)));

    renderPage(CAN_VIEW_ONLY);

    await screen.findByText('Acta N.° AM-EPIS-01/2026');
    expect(screen.queryByRole('button', { name: 'Enviar a revisión' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Devolver a Borrador' })).not.toBeInTheDocument();
  });

  it('shows conflict alert on 409 and re-enables the submit button', async () => {
    const user = userEvent.setup();
    const draft = makeMinutes({ status: 'DRAFT' });
    server.use(
      http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(draft)),
      http.post('*/minutes/min-1/review', () =>
        HttpResponse.json({ error: { code: 'CONFLICT' } }, { status: 409 }),
      ),
    );

    renderPage(CAN_REVIEW);

    const submitButton = await screen.findByRole('button', { name: 'Enviar a revisión' });
    await user.click(submitButton);

    expect(
      await screen.findByText('El acta cambió; revisa su estado y vuelve a intentarlo.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Enviar a revisión' })).toBeEnabled(),
    );
  });

  it('shares a single network request on double click even under StrictMode', async () => {
    const user = userEvent.setup();
    const draft = makeMinutes({ status: 'DRAFT' });
    const inReview = makeMinutes({
      status: 'IN_REVIEW',
      reviewSnapshot: {
        frozenAt: '2026-12-12T09:00:00.000Z',
        signers: [{ fullName: 'Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
        evidences: [],
        omittedEvidenceCount: 0,
      },
    });
    let requests = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(draft)),
      http.post('*/minutes/min-1/review', async () => {
        requests += 1;
        await gate;
        return HttpResponse.json(inReview);
      }),
    );

    renderPage(CAN_REVIEW, true);

    const button = await screen.findByRole('button', { name: 'Enviar a revisión' });
    await user.dblClick(button);

    await waitFor(() => expect(requests).toBe(1));
    release();

    expect(await screen.findByText('Firmantes congelados')).toBeInTheDocument();
    expect(requests).toBe(1);
  });

  it('restores focus to the return button when the dialog is cancelled by keyboard', async () => {
    const user = userEvent.setup();
    const inReview = makeMinutes({
      status: 'IN_REVIEW',
      reviewSnapshot: {
        frozenAt: '2026-12-12T09:00:00.000Z',
        signers: [{ fullName: 'Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
        evidences: [],
        omittedEvidenceCount: 0,
      },
    });
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(inReview)));

    renderPage(CAN_REVIEW);

    const returnButton = await screen.findByRole('button', { name: 'Devolver a Borrador' });
    await user.click(returnButton);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Devolver a Borrador' })).toHaveFocus();
  });

  it('warns about a missing committee and disables the submit button with the reason (HU-092, CA4)', async () => {
    server.use(
      http.get('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(makeMinutes({ status: 'DRAFT', submitBlockers: ['COMMITTEE_MISSING'] })),
      ),
    );

    renderPage([...CAN_REVIEW, { code: 'comite.ver', scope: 'GLOBAL' }]);

    const notice = await screen.findByText(
      /No hay un Comité de Calidad vigente en la fecha de la sesión/i,
    );
    const submit = screen.getByRole('button', { name: 'Enviar a revisión' });
    expect(submit).toBeDisabled();
    expect(submit).toHaveAttribute('aria-describedby', notice.closest('[id]')?.id);
    expect(screen.getByRole('link', { name: 'Ir a Comité de Calidad →' })).toHaveAttribute(
      'href',
      '/comite-calidad',
    );
  });

  it('shows the committee notice without a link when the user cannot see the committee', async () => {
    server.use(
      http.get('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(makeMinutes({ status: 'DRAFT', submitBlockers: ['COMMITTEE_MISSING'] })),
      ),
    );

    renderPage(CAN_REVIEW);

    expect(
      await screen.findByText(/No hay un Comité de Calidad vigente en la fecha de la sesión/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Pídelo al Presidente del Comité.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ir a Comité de Calidad/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar a revisión' })).toBeDisabled();
  });

  it('enables the submit button without a notice when a committee is in force (HU-092, CA5)', async () => {
    server.use(
      http.get('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(makeMinutes({ status: 'DRAFT', submitBlockers: [] })),
      ),
    );

    renderPage(CAN_REVIEW);

    const submit = await screen.findByRole('button', { name: 'Enviar a revisión' });
    expect(submit).toBeEnabled();
    expect(screen.queryByText(/No hay un Comité de Calidad vigente/i)).not.toBeInTheDocument();
  });

  it('does not show the committee notice to a user who cannot submit', async () => {
    server.use(
      http.get('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(makeMinutes({ status: 'DRAFT', submitBlockers: ['COMMITTEE_MISSING'] })),
      ),
    );

    renderPage(CAN_VIEW_ONLY);

    await screen.findByText(/AM-EPIS-01\/2026/);
    expect(screen.queryByText(/No hay un Comité de Calidad vigente/i)).not.toBeInTheDocument();
  });
});
