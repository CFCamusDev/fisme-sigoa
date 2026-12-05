import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { sessionKeys } from '@/features/sessions';
import { makeMinutes } from '../test/minutes-fixtures';
import { minutesKeys } from './minutes-keys';
import { useReturnMinutesToDraft } from './use-return-minutes-to-draft';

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
  body: {
    expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
    comment: 'Revisar el acuerdo 2',
  },
};

describe('useReturnMinutesToDraft (HU-044, T-044-08)', () => {
  it('stores the returned draft minutes in the session cache', async () => {
    const returned = makeMinutes({
      status: 'DRAFT',
      reviewSnapshot: null,
      returnComment: 'Revisar el acuerdo 2',
    });
    server.use(http.post('*/minutes/min-1/return', () => HttpResponse.json(returned)));
    const { queryClient, wrapper } = createWrapper();
    queryClient.setQueryData(sessionKeys.evidences('sess-1'), { items: [] });

    const { result } = renderHook(() => useReturnMinutesToDraft('sess-1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(variables);
    });

    expect(queryClient.getQueryData(minutesKeys.bySession('sess-1'))).toEqual(returned);
    expect(queryClient.getQueryState(sessionKeys.evidences('sess-1'))?.isInvalidated).toBe(true);
  });

  it('shares one in-flight request for repeated returns', async () => {
    let requests = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post('*/minutes/min-1/return', async () => {
        requests += 1;
        await gate;
        return HttpResponse.json(makeMinutes({ status: 'DRAFT', returnComment: 'Motivo' }));
      }),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useReturnMinutesToDraft('sess-1'), { wrapper });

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
      http.post('*/minutes/min-1/return', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'El acta cambió.' } },
          { status: 409 },
        ),
      ),
    );
    const { queryClient, wrapper } = createWrapper();
    queryClient.setQueryData(minutesKeys.bySession('sess-1'), makeMinutes({ status: 'IN_REVIEW' }));
    const { result } = renderHook(() => useReturnMinutesToDraft('sess-1'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(variables).catch(() => undefined);
    });

    expect(result.current.isError).toBe(true);
    expect(result.current.error?.status).toBe(409);
    expect(queryClient.getQueryState(minutesKeys.bySession('sess-1'))?.isInvalidated).toBe(true);
  });
});
