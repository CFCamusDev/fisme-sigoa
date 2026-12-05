import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { makeConvocationDto, makeConvocationOverview } from '../test/sessions-fixtures';
import { useConvokeSession } from './use-convoke-session';
import { useRetryConvocation } from './use-retry-convocation';
import { useSessionConvocations } from './use-session-convocations';

function createGate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function createWrapper(strict = false) {
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: React.ReactNode }) => {
    const tree = <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    return strict ? <StrictMode>{tree}</StrictMode> : tree;
  };
  return { queryClient, wrapper };
}

describe('useSessionConvocations (HU-083, T-083-15)', () => {
  it('loads the overview and stays idle without a session id', async () => {
    server.use(
      http.get('*/sessions/sess-1/convocations', () =>
        HttpResponse.json(makeConvocationOverview({ retryableCount: 2 })),
      ),
    );
    const { wrapper } = createWrapper();

    const idle = renderHook(() => useSessionConvocations(undefined), { wrapper });
    const loaded = renderHook(() => useSessionConvocations('sess-1'), { wrapper });

    await waitFor(() => expect(loaded.result.current.isSuccess).toBe(true));
    expect(loaded.result.current.data?.retryableCount).toBe(2);
    expect(idle.result.current.fetchStatus).toBe('idle');
  });
});

describe('useConvokeSession (HU-083, T-083-15)', () => {
  it('shares one POST among 5 simultaneous callers, also under StrictMode', async () => {
    let posts = 0;
    const gate = createGate();
    server.use(
      http.post('*/sessions/sess-1/convocations', async () => {
        posts += 1;
        await gate.promise;
        return HttpResponse.json(makeConvocationDto(), { status: 201 });
      }),
    );
    const { wrapper } = createWrapper(true);
    const { result } = renderHook(() => useConvokeSession(), { wrapper });

    let results: unknown[] = [];
    await act(async () => {
      const calls = Array.from({ length: 5 }, () =>
        result.current.mutateAsync({ sessionId: 'sess-1', data: { kind: 'CONVOCATION' } }),
      );
      await waitFor(() => expect(posts).toBe(1));
      gate.release();
      results = await Promise.all(calls);
    });

    expect(posts).toBe(1);
    expect(new Set(results.map((r) => JSON.stringify(r))).size).toBe(1);
  });

  it('uses a different key per kind so an update is not swallowed by a convocation', async () => {
    let posts = 0;
    server.use(
      http.post('*/sessions/sess-1/convocations', () => {
        posts += 1;
        return HttpResponse.json(makeConvocationDto(), { status: 201 });
      }),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useConvokeSession(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ sessionId: 'sess-1', data: { kind: 'CONVOCATION' } });
      await result.current.mutateAsync({ sessionId: 'sess-1', data: { kind: 'UPDATE' } });
    });

    expect(posts).toBe(2);
  });

  it('invalidates the overview on success and on 409', async () => {
    let gets = 0;
    let conflict = false;
    server.use(
      http.get('*/sessions/sess-1/convocations', () => {
        gets += 1;
        return HttpResponse.json(makeConvocationOverview());
      }),
      http.post('*/sessions/sess-1/convocations', () =>
        conflict
          ? HttpResponse.json({ message: 'Ya convocada' }, { status: 409 })
          : HttpResponse.json(makeConvocationDto(), { status: 201 }),
      ),
    );
    const { wrapper } = createWrapper();
    const query = renderHook(() => useSessionConvocations('sess-1'), { wrapper });
    await waitFor(() => expect(query.result.current.isSuccess).toBe(true));
    expect(gets).toBe(1);
    const { result } = renderHook(() => useConvokeSession(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ sessionId: 'sess-1', data: { kind: 'CONVOCATION' } });
    });
    await waitFor(() => expect(gets).toBe(2));

    conflict = true;
    await act(async () => {
      await expect(
        result.current.mutateAsync({ sessionId: 'sess-1', data: { kind: 'UPDATE' } }),
      ).rejects.toThrow();
    });
    await waitFor(() => expect(gets).toBe(3));
  });
});

describe('useRetryConvocation (HU-083, T-083-15)', () => {
  it('shares one POST among 5 simultaneous retries', async () => {
    let posts = 0;
    const gate = createGate();
    server.use(
      http.post('*/sessions/sess-1/convocations/retry', async () => {
        posts += 1;
        await gate.promise;
        return HttpResponse.json(makeConvocationDto());
      }),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useRetryConvocation(), { wrapper });

    await act(async () => {
      const calls = Array.from({ length: 5 }, () => result.current.mutateAsync('sess-1'));
      await waitFor(() => expect(posts).toBe(1));
      gate.release();
      await Promise.all(calls);
    });

    expect(posts).toBe(1);
  });

  it('allows a new retry once the previous one finished', async () => {
    let posts = 0;
    server.use(
      http.post('*/sessions/sess-1/convocations/retry', () => {
        posts += 1;
        return HttpResponse.json(makeConvocationDto());
      }),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useRetryConvocation(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync('sess-1');
      await result.current.mutateAsync('sess-1');
    });

    expect(posts).toBe(2);
  });
});
