import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMutation } from '@tanstack/react-query';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { createQueryClient } from '@/lib/query-client';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { ONBOARDING_PROGRESS_REFRESH } from '../hooks/onboarding-keys';
import { FirstStepsPanel } from './first-steps-panel';

const URL = 'http://localhost:3000/me/onboarding-progress';
const GRANTS = [
  { code: 'parametro.editar', scope: 'GLOBAL' },
  { code: 'parametro.ver', scope: 'GLOBAL' },
] as const;

function SaveButton({ count = 1 }: { readonly count?: number }) {
  const mutation = useMutation({
    mutationFn: async () => 'ok',
    meta: ONBOARDING_PROGRESS_REFRESH,
  });
  return (
    <button
      type="button"
      onClick={() => {
        for (let index = 0; index < count; index += 1) {
          mutation.mutate();
        }
      }}
    >
      Guardar
    </button>
  );
}

describe('First steps refresh after mutations (HU-095, CA5)', () => {
  it('refreshes first steps after creating a semester without reloading and announces it', async () => {
    const user = userEvent.setup();
    let done = false;
    server.use(
      http.get(URL, () => HttpResponse.json({ milestones: [{ key: 'SEMESTER_CURRENT', done }] })),
    );
    renderWithProviders(
      <>
        <SaveButton />
        <FirstStepsPanel />
      </>,
      { permissions: GRANTS, queryClient: createQueryClient() },
    );
    expect(await screen.findByText('0 de 1 listos')).toBeInTheDocument();

    done = true;
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Todo listo')).toBeInTheDocument();
    expect(document.querySelector('[aria-live="polite"]')).toHaveTextContent(
      'Listo: Semestre registrado',
    );
  });

  it('issues one progress request for N simultaneous mutations across five rounds', async () => {
    const user = userEvent.setup();
    let calls = 0;
    let release: (() => void) | null = null;
    server.use(
      http.get(URL, async () => {
        calls += 1;
        if (release === null && calls > 1) {
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return HttpResponse.json({ milestones: [{ key: 'SEMESTER_CURRENT', done: false }] });
      }),
    );
    renderWithProviders(
      <>
        <SaveButton count={6} />
        <FirstStepsPanel />
      </>,
      { permissions: GRANTS, queryClient: createQueryClient() },
    );
    expect(await screen.findByText('0 de 1 listos')).toBeInTheDocument();
    expect(calls).toBe(1);

    for (let round = 0; round < 5; round += 1) {
      const before = calls;
      release = null;
      await user.click(screen.getByRole('button', { name: 'Guardar' }));
      await waitFor(() => expect(calls).toBeGreaterThan(before));
      // Las otras cinco mutaciones ya terminaron: ninguna lanzó otra lectura mientras había una en vuelo.
      await act(async () => {
        await Promise.resolve();
      });
      expect(calls).toBe(before + 1);
      (release as (() => void) | null)?.();
      await waitFor(() => expect(screen.getByText('0 de 1 listos')).toBeInTheDocument());
    }
  });
});
