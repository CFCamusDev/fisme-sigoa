import { type ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useReviewMeasurement, useSubmitMeasurement } from './use-measurement-transitions';

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function transitionResponse(status: 'SENT' | 'REVIEWED') {
  return {
    id: 'meas-1',
    courseOfferingId: 'co-1',
    instrumentId: 'inst-1',
    status,
    observations: null,
    submittedAt: '2026-12-08T10:00:00.000Z',
    reviewedAt: status === 'REVIEWED' ? '2026-12-08T11:00:00.000Z' : null,
    parametersUsed: status === 'REVIEWED' ? { ACHIEVEMENT_THRESHOLD: 14 } : null,
  };
}

function wrapper({ children }: { readonly children: ReactNode }) {
  return <QueryClientProvider client={createTestQueryClient()}>{children}</QueryClientProvider>;
}

describe('measurement transition hooks (HU-059, T-059-19)', () => {
  it('sends a single request for simultaneous submit calls', async () => {
    let postCount = 0;
    const gate = createGate();
    server.use(
      http.post('*/measurements/meas-1/submit', async () => {
        postCount += 1;
        await gate.promise;
        return HttpResponse.json(transitionResponse('SENT'));
      }),
    );

    const { result } = renderHook(() => useSubmitMeasurement(), { wrapper });

    let calls!: Promise<unknown[]>;
    act(() => {
      calls = Promise.all([
        result.current.mutateAsync({ measurementId: 'meas-1' }),
        result.current.mutateAsync({ measurementId: 'meas-1' }),
        result.current.mutateAsync({ measurementId: 'meas-1' }),
      ]);
    });
    await waitFor(() => expect(postCount).toBe(1));

    gate.release();
    const responses = await calls;
    expect(responses).toHaveLength(3);
    expect(postCount).toBe(1);
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });

  it('exposes the typed conflict when the measurement already changed state', async () => {
    server.use(
      http.post('*/measurements/meas-1/review', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'Ya fue resuelta', requestId: 'req-1' } },
          { status: 409 },
        ),
      ),
    );

    const { result } = renderHook(() => useReviewMeasurement(), { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync({ measurementId: 'meas-1' })).rejects.toMatchObject({
        status: 409,
      });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
