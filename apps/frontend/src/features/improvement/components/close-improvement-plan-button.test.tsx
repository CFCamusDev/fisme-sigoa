import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { CloseImprovementPlanButton } from './close-improvement-plan-button';

function createGate() {
  let release: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { opened, release };
}

describe('CloseImprovementPlanButton (HU-096, T-096-13)', () => {
  it('disables the confirm button while closing', async () => {
    const user = userEvent.setup({ delay: null });
    const gate = createGate();
    const onClosed = vi.fn();
    let calls = 0;

    server.use(
      http.post('*/improvement-plans/plan-1/close', async () => {
        calls += 1;
        await gate.opened;
        return HttpResponse.json({
          id: 'plan-1',
          programId: 'prog-1',
          year: 2027,
          status: 'CLOSED',
          resolutionId: 'res-1',
          submittedAt: '2027-04-05T12:00:00.000Z',
          approvedAt: '2027-04-06T12:00:00.000Z',
          actionCount: 1,
          createdAt: '2027-04-01T10:00:00.000Z',
        });
      }),
    );

    renderWithProviders(
      <CloseImprovementPlanButton
        planId="plan-1"
        year={2027}
        pendingEvaluationCount={0}
        hasActions
        onClosed={onClosed}
      />,
      { withRouter: false },
    );

    await user.click(screen.getByRole('button', { name: 'Cerrar plan' }));
    const confirmButton = await screen.findByRole('button', { name: 'Confirmar' });
    await Promise.all([
      user.click(confirmButton),
      (async () => {
        expect(await screen.findByRole('button', { name: 'Cerrando…' })).toBeDisabled();
        gate.release();
      })(),
    ]);

    await waitFor(() => expect(onClosed).toHaveBeenCalledTimes(1));
    expect(calls).toBe(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
