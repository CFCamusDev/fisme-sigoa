import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { useAuthStore } from '@/stores/auth.store';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { MeasurementActions } from './measurement-actions';

describe('MeasurementActions (HU-096, T-096-36)', () => {
  it('returns a measurement showing the singular hint', async () => {
    const user = userEvent.setup();
    let capturedBody: unknown = null;

    useAuthStore.setState({
      accessToken: 'test-access-token',
      accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
      refreshTokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      user: {
        id: 'pres-1',
        names: 'Presidente',
        firstSurname: 'Prueba',
        secondSurname: null,
        email: 'presidente@example.test',
      },
    });

    const queryClient = createTestQueryClient();
    queryClient.setQueryData(['me', 'permissions', 'pres-1'], {
      userId: 'pres-1',
      roles: ['COMMITTEE_PRESIDENT'],
      permissions: [{ code: 'medicion.devolver', scope: 'GLOBAL' }],
    });

    server.use(
      http.post('*/measurements/meas-1/return', async ({ request }) => {
        capturedBody = await request.json();
        return HttpResponse.json({
          id: 'meas-1',
          courseOfferingId: 'co-1',
          instrumentId: 'inst-1',
          status: 'IN_PROGRESS',
          observations: 'Corregir puntaje',
          submittedAt: '2026-12-09T10:00:00.000Z',
          reviewedAt: null,
          parametersUsed: null,
        });
      }),
    );

    render(
      <QueryClientProvider client={queryClient}>
        <MeasurementActions
          measurement={{
            id: 'meas-1',
            courseOfferingId: 'co-1',
            instrumentId: 'inst-1',
            status: 'SENT',
            observations: null,
            submittedAt: '2026-12-09T10:00:00.000Z',
            reviewedAt: null,
            createdAt: '2026-12-08T10:00:00.000Z',
          }}
        />
      </QueryClientProvider>,
    );

    await user.click(screen.getByRole('button', { name: /Devolver/i }));

    expect(screen.getByText('Mínimo 1 carácter')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Devolver' }));
    expect(screen.getByText('El motivo debe tener al menos 1 carácter.')).toBeInTheDocument();
    expect(capturedBody).toBeNull();

    await user.type(screen.getByLabelText('Observaciones'), 'Corregir puntaje');
    await user.click(screen.getByRole('button', { name: 'Devolver' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(capturedBody).toEqual({ observations: 'Corregir puntaje' });
  });
});
