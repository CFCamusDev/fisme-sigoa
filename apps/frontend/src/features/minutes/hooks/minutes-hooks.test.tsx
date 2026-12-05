import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { makeMinutes } from '../test/minutes-fixtures';
import { minutesKeys } from './minutes-keys';
import { useGenerateMinutes } from './use-generate-minutes';
import { useSessionMinutes } from './use-session-minutes';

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

describe('useSessionMinutes (HU-042, T-042-13)', () => {
  it('does not query without a session id', () => {
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useSessionMinutes(undefined), { wrapper });

    expect(result.current.fetchStatus).toBe('idle');
  });

  it('returns the minutes of the session', async () => {
    server.use(http.get('*/sessions/sess-1/minutes', () => HttpResponse.json(makeMinutes())));
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useSessionMinutes('sess-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.number).toBe('AM-EPIS-01/2026');
  });

  it('returns null while the session has no minutes', async () => {
    server.use(
      http.get('*/sessions/sess-1/minutes', () =>
        HttpResponse.json({ error: { code: 'NOT_FOUND', message: 'Sin acta.' } }, { status: 404 }),
      ),
    );
    const { wrapper } = createWrapper();

    const { result } = renderHook(() => useSessionMinutes('sess-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });
});

describe('useGenerateMinutes (HU-042, T-042-13)', () => {
  it('stores the generated minutes in the session cache', async () => {
    server.use(
      http.post('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(makeMinutes(), { status: 201 }),
      ),
    );
    const { queryClient, wrapper } = createWrapper();
    const { result } = renderHook(() => useGenerateMinutes(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync('sess-1');
    });

    expect(queryClient.getQueryData(minutesKeys.bySession('sess-1'))).toMatchObject({
      id: 'min-1',
      status: 'DRAFT',
    });
  });

  it('shares one request among simultaneous callers', async () => {
    let requests = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post('*/sessions/sess-1/minutes', async () => {
        requests += 1;
        await gate;
        return HttpResponse.json(makeMinutes(), { status: 201 });
      }),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useGenerateMinutes(), { wrapper });

    let calls: Promise<unknown[]> = Promise.resolve([]);
    act(() => {
      calls = Promise.all([
        result.current.mutateAsync('sess-1'),
        result.current.mutateAsync('sess-1'),
        result.current.mutateAsync('sess-1'),
      ]);
    });
    await waitFor(() => expect(requests).toBe(1));
    release();
    await act(async () => {
      await calls;
    });

    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(requests).toBe(1);
  });

  it('refetches the minutes after a 409 conflict', async () => {
    server.use(
      http.post('*/sessions/sess-1/minutes', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'La sesión ya tiene un acta.' } },
          { status: 409 },
        ),
      ),
    );
    const { queryClient, wrapper } = createWrapper();
    queryClient.setQueryData(minutesKeys.bySession('sess-1'), null);
    const { result } = renderHook(() => useGenerateMinutes(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync('sess-1').catch(() => undefined);
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryState(minutesKeys.bySession('sess-1'))?.isInvalidated).toBe(true);
  });
});
