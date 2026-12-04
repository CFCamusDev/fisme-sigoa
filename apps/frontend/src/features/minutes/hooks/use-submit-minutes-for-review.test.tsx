import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { sessionKeys } from '@/features/sessions';
import { makeMinutes } from '../test/minutes-fixtures';
import { minutesKeys } from './minutes-keys';
import { useSubmitMinutesForReview } from './use-submit-minutes-for-review';

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

const variables = {
  minutesId: 'min-1',
  body: { expectedUpdatedAt: '2026-12-11T10:30:00.000Z' },
};

describe('useSubmitMinutesForReview (HU-044, T-044-08)', () => {
  it('stores the in-review minutes in the session cache', async () => {
    const inReview = makeMinutes({
      status: 'IN_REVIEW',
      reviewSnapshot: {
        frozenAt: '2026-12-12T09:00:00.000Z',
        signers: [{ fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
        evidences: [],
        omittedEvidenceCount: 0,
      },
    });
    server.use(http.post('*/minutes/min-1/review', () => HttpResponse.json(inReview)));
    const { queryClient, wrapper } = createWrapper();
    queryClient.setQueryData(sessionKeys.evidences('sess-1'), { items: [] });

    const { result } = renderHook(() => useSubmitMinutesForReview('sess-1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(variables);
    });

    expect(queryClient.getQueryData(minutesKeys.bySession('sess-1'))).toEqual(inReview);
    expect(queryClient.getQueryState(sessionKeys.evidences('sess-1'))?.isInvalidated).toBe(true);
  });

  it('shares one in-flight request for repeated submissions', async () => {
    let requests = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post('*/minutes/min-1/review', async () => {
        requests += 1;
        await gate;
        return HttpResponse.json(makeMinutes({ status: 'IN_REVIEW' }));
      }),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useSubmitMinutesForReview('sess-1'), { wrapper });

    let calls!: Promise<unknown[]>;
    act(() => {
      calls = Promise.all([
        result.current.mutateAsync(variables),
        result.current.mutateAsync(variables),
        result.current.mutateAsync(variables),
      ]);
    });
    await waitFor(() => expect(requests).toBe(1));
    release();
    await act(async () => {
      await calls;
    });

    expect(requests).toBe(1);
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });

  it('invalidates the session minutes after a 409 conflict', async () => {
    server.use(
      http.post('*/minutes/min-1/review', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'El acta cambió.' } },
          { status: 409 },
        ),
      ),
    );
    const { queryClient, wrapper } = createWrapper();
    queryClient.setQueryData(minutesKeys.bySession('sess-1'), makeMinutes());
    const { result } = renderHook(() => useSubmitMinutesForReview('sess-1'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(variables).catch(() => undefined);
    });

    expect(result.current.isError).toBe(true);
    expect(result.current.error?.status).toBe(409);
    expect(queryClient.getQueryState(minutesKeys.bySession('sess-1'))?.isInvalidated).toBe(true);
  });
});
