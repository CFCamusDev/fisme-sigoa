import { StrictMode } from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { QueryClient } from '@tanstack/react-query';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { renderWithProviders } from '@/test/render';
import { onboardingKeys } from '../hooks/onboarding-keys';
import { FirstStepsPanel } from './first-steps-panel';

const URL = 'http://localhost:3000/me/onboarding-progress';
const USER_ID = 'usr-test-default';

const ADMIN_GRANTS = [
  { code: 'parametro.editar', scope: 'GLOBAL' },
  { code: 'parametro.ver', scope: 'GLOBAL' },
] as const;

const PRESIDENT_GRANTS = [
  { code: 'instrumento.aprobar', scope: 'GLOBAL' },
  { code: 'instrumento.ver', scope: 'GLOBAL' },
  { code: 'comite.ver', scope: 'GLOBAL' },
] as const;

/** Espera a que la consulta de avance termine (éxito o error): el router monta de forma asíncrona. */
async function waitForProgress(queryClient: QueryClient) {
  await waitFor(() =>
    expect(['success', 'error']).toContain(
      queryClient.getQueryState(onboardingKeys.progress(USER_ID))?.status,
    ),
  );
}

function respondWith(milestones: unknown[]) {
  server.use(http.get(URL, () => HttpResponse.json({ milestones })));
}

function holdResponse(milestones: unknown[]) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get(URL, async () => {
      await gate;
      return HttpResponse.json({ milestones });
    }),
  );
  return release;
}

describe('FirstStepsPanel (HU-095, CA5)', () => {
  it('shows a loading message while the progress is held and then the card', async () => {
    const release = holdResponse([{ key: 'SEMESTER_CURRENT', done: false }]);
    renderWithProviders(<FirstStepsPanel />, { permissions: ADMIN_GRANTS });

    expect(await screen.findByText('Cargando tus primeros pasos…')).toBeInTheDocument();
    release();

    expect(await screen.findByText('0 de 1 listos')).toBeInTheDocument();
    expect(screen.queryByText('Cargando tus primeros pasos…')).not.toBeInTheDocument();
  });

  it('draws nothing when the profile receives no milestones', async () => {
    respondWith([]);
    const { container, queryClient } = renderWithProviders(<FirstStepsPanel />, {
      permissions: ADMIN_GRANTS,
    });

    await waitForProgress(queryClient);
    expect(container.querySelector('#first-steps-heading')).toBeNull();
    expect(screen.queryByText('Cargando tus primeros pasos…')).not.toBeInTheDocument();
  });

  it('shows an error with a retry that loads the card', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(URL, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json(
              { error: { code: 'INTERNAL_ERROR', message: 'Error interno' } },
              { status: 500 },
            )
          : HttpResponse.json({ milestones: [{ key: 'SEMESTER_CURRENT', done: true }] });
      }),
    );
    renderWithProviders(<FirstStepsPanel />, { permissions: ADMIN_GRANTS });

    await user.click(await screen.findByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Todo listo')).toBeInTheDocument();
  });

  it('draws nothing when the server answers forbidden', async () => {
    server.use(
      http.get(URL, () =>
        HttpResponse.json(
          { error: { code: 'FORBIDDEN', message: 'Sin permiso' } },
          { status: 403 },
        ),
      ),
    );
    const { queryClient } = renderWithProviders(<FirstStepsPanel />, { permissions: ADMIN_GRANTS });

    await waitForProgress(queryClient);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Primeros pasos' })).not.toBeInTheDocument();
  });

  it('shows done and pending with icon and text, never only color', async () => {
    respondWith([
      { key: 'COMMITTEE_CURRENT', done: true },
      { key: 'INSTRUMENTS_PENDING', done: false, count: 3 },
    ]);
    renderWithProviders(<FirstStepsPanel />, { permissions: PRESIDENT_GRANTS });

    const committee = (await screen.findByText('Comité vigente')).closest('li');
    const queue = screen.getByText('Instrumentos por aprobar').closest('li');
    expect(committee).not.toBeNull();
    expect(within(committee as HTMLElement).getByText('Listo')).toBeInTheDocument();
    expect(committee?.querySelector('svg')).not.toBeNull();
    expect(within(queue as HTMLElement).getByText('Pendiente · 3')).toBeInTheDocument();
    expect(queue?.querySelector('svg')).not.toBeNull();
    expect(screen.getByText('1 de 2 listos')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Avance de primeros pasos' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
  });

  it('links an action only when the user has the permission', async () => {
    respondWith([
      { key: 'SEMESTER_CURRENT', done: false },
      { key: 'TEACHER_ACCOUNTS', done: false },
    ]);
    renderWithProviders(<FirstStepsPanel />, { permissions: ADMIN_GRANTS });

    expect(await screen.findByRole('link', { name: 'Ir a Semestres' })).toBeInTheDocument();
    const accounts = screen.getByText('Cuentas de docentes').closest('li');
    expect(within(accounts as HTMLElement).queryByRole('link')).toBeNull();
  });

  it('shows the teacher group when the user is also a teacher', async () => {
    respondWith([
      { key: 'SEMESTER_CURRENT', done: true },
      { key: 'MY_OFFERING', done: false, count: 0 },
    ]);
    renderWithProviders(<FirstStepsPanel />, {
      permissions: [...ADMIN_GRANTS, { code: 'instrumento.editar', scope: 'OWN' }],
    });

    expect(await screen.findByRole('heading', { name: 'Como docente' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Administrador' })).toBeInTheDocument();
  });

  it('collapses with a stored preference and hides once everything is done', async () => {
    const user = userEvent.setup();
    respondWith([{ key: 'SEMESTER_CURRENT', done: true }]);
    renderWithProviders(<FirstStepsPanel />, { permissions: ADMIN_GRANTS });

    const toggle = await screen.findByRole('button', { name: /Plegar/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    expect(screen.getByRole('button', { name: /Mostrar/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(localStorage.getItem(`sigoa.onboarding.first-steps.collapsed.${USER_ID}`)).toBe('1');

    await user.click(screen.getByRole('button', { name: 'Ocultar' }));

    expect(screen.queryByRole('heading', { name: 'Primeros pasos' })).not.toBeInTheDocument();
    expect(localStorage.getItem(`sigoa.onboarding.first-steps.hidden.${USER_ID}`)).toBe('1');
  });

  it('starts hidden and collapsed from the stored preferences', async () => {
    localStorage.setItem(`sigoa.onboarding.first-steps.hidden.${USER_ID}`, '1');
    respondWith([{ key: 'SEMESTER_CURRENT', done: true }]);
    const { queryClient } = renderWithProviders(<FirstStepsPanel />, { permissions: ADMIN_GRANTS });

    await waitForProgress(queryClient);
    expect(screen.queryByRole('heading', { name: 'Primeros pasos' })).not.toBeInTheDocument();
  });

  it('requests the progress once under StrictMode', async () => {
    let calls = 0;
    server.use(
      http.get(URL, () => {
        calls += 1;
        return HttpResponse.json({ milestones: [{ key: 'SEMESTER_CURRENT', done: false }] });
      }),
    );
    renderWithProviders(
      <StrictMode>
        <FirstStepsPanel />
      </StrictMode>,
      { permissions: ADMIN_GRANTS },
    );

    expect(await screen.findByText('0 de 1 listos')).toBeInTheDocument();
    expect(calls).toBe(1);
  });

  it('announces a completed milestone without a status role', async () => {
    let done = false;
    server.use(
      http.get(URL, () => HttpResponse.json({ milestones: [{ key: 'SEMESTER_CURRENT', done }] })),
    );
    const { queryClient } = renderWithProviders(<FirstStepsPanel />, { permissions: ADMIN_GRANTS });
    expect(await screen.findByText('0 de 1 listos')).toBeInTheDocument();

    done = true;
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: onboardingKeys.progress(USER_ID) });
    });

    expect(await screen.findByText('Todo listo')).toBeInTheDocument();
    const live = document.querySelector('[aria-live="polite"]');
    expect(live).toHaveTextContent('Listo: Semestre registrado');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
