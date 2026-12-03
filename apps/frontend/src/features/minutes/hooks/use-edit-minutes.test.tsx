import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { makeMinutes } from '../test/minutes-fixtures';
import { minutesKeys } from './minutes-keys';
import { useEditMinutes } from './use-edit-minutes';

function createWrapper() {
  // Sin recolección: la prueba lee la caché sin observadores activos.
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
    agenda: ['Punto'],
    contributions: [{ id: 'c-1', text: 'Texto' }],
  },
};

describe('useEditMinutes (HU-043, T-043-06)', () => {
  it('stores the edited minutes in the session cache', async () => {
    const edited = makeMinutes({ updatedAt: '2026-12-12T09:00:00.000Z' });
    server.use(http.patch('*/minutes/min-1', () => HttpResponse.json(edited)));
    const { queryClient, wrapper } = createWrapper();

    const { result } = renderHook(() => useEditMinutes('sess-1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(variables);
    });

    expect(queryClient.getQueryData(minutesKeys.bySession('sess-1'))).toEqual(edited);
  });

  it('shares one in-flight request between repeated saves', async () => {
    let requests = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('*/minutes/min-1', async () => {
        requests += 1;
        await gate;
        return HttpResponse.json(makeMinutes());
      }),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useEditMinutes('sess-1'), { wrapper });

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

  it('refetches the minutes after a stale (409) save', async () => {
    server.use(
      http.patch('*/minutes/min-1', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'El acta cambió.' } },
          { status: 409 },
        ),
      ),
    );
    const { queryClient, wrapper } = createWrapper();
    queryClient.setQueryData(minutesKeys.bySession('sess-1'), makeMinutes());
    const { result } = renderHook(() => useEditMinutes('sess-1'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(variables).catch(() => undefined);
    });

    expect(result.current.isError).toBe(true);
    expect(result.current.error?.status).toBe(409);
    expect(queryClient.getQueryState(minutesKeys.bySession('sess-1'))?.isInvalidated).toBe(true);
  });
});
