import { StrictMode, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { shouldRetryQuery } from '@/lib/query-client';
import { server } from '@/test/msw/server';
import {
  buildBelowTargetResponse,
  buildHistoryResponse,
  buildResultsResponse,
} from '@/test/attribute-results-fixtures';
import { resultsKeys } from './results-keys';
import { useAttributeHistory } from './use-attribute-history';
import { useAttributeResults } from './use-attribute-results';
import { useAttributesBelowTarget } from './use-attributes-below-target';
import { useRecalculateAttributeResults } from './use-recalculate-attribute-results';

function createClient() {
  // Con el reintento real de la aplicación: los 4xx no deben repetirse.
  return new QueryClient({
    defaultOptions: { queries: { retry: shouldRetryQuery, retryDelay: 0 } },
  });
}

function wrapperFor(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

function errorBody(code: string) {
  return { error: { code, message: 'Error de prueba', requestId: 'req-1' } };
}

describe('useAttributeResults (HU-061, T-061-12)', () => {
  it('parses the response with the shared schema', async () => {
    server.use(
      http.get('*/results/graduate-attributes', ({ request }) => {
        expect(new URL(request.url).searchParams.get('semester')).toBe('2026-I');
        return HttpResponse.json(buildResultsResponse());
      }),
    );

    const { result } = renderHook(() => useAttributeResults('2026-I'), {
      wrapper: wrapperFor(createClient()),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.results[0]?.attributeCode).toBe('AG-C01');
  });

  it('does not request anything without a semester', async () => {
    let calls = 0;
    server.use(
      http.get('*/results/graduate-attributes', () => {
        calls += 1;
        return HttpResponse.json(buildResultsResponse());
      }),
    );

    const { result } = renderHook(() => useAttributeResults(undefined), {
      wrapper: wrapperFor(createClient()),
    });

    expect(result.current.fetchStatus).toBe('idle');
    expect(calls).toBe(0);
  });

  it.each([403, 404, 409])('does not retry on %i', async (status) => {
    let calls = 0;
    server.use(
      http.get('*/results/graduate-attributes', () => {
        calls += 1;
        return HttpResponse.json(errorBody('ERROR'), { status });
      }),
    );

    const { result } = renderHook(() => useAttributeResults('2026-I'), {
      wrapper: wrapperFor(createClient()),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.status).toBe(status);
    expect(calls).toBe(1);
  });
});

describe('useRecalculateAttributeResults (HU-061, T-061-12)', () => {
  it('stores the recalculation response in the cache without a second request', async () => {
    let gets = 0;
    server.use(
      http.get('*/results/graduate-attributes', () => {
        gets += 1;
        return HttpResponse.json(buildResultsResponse());
      }),
      http.post('*/results/graduate-attributes/recalculate', async ({ request }) => {
        expect(await request.json()).toEqual({ semester: '2026-I', baseVersion: 1 });
        return HttpResponse.json(buildResultsResponse({ version: 2 }));
      }),
    );
    const client = createClient();
    const { result } = renderHook(
      () => ({
        query: useAttributeResults('2026-I'),
        recalculate: useRecalculateAttributeResults(),
      }),
      { wrapper: wrapperFor(client) },
    );
    await waitFor(() => expect(result.current.query.isSuccess).toBe(true));

    await act(async () => {
      await result.current.recalculate.mutateAsync({ semester: '2026-I', baseVersion: 1 });
    });

    await waitFor(() => expect(result.current.query.data?.version).toBe(2));
    expect(gets).toBe(1);
    expect(client.getQueryData(resultsKeys.bySemester('2026-I'))).toMatchObject({ version: 2 });
  });

  it('invalidates the query on a version conflict', async () => {
    let gets = 0;
    server.use(
      http.get('*/results/graduate-attributes', () => {
        gets += 1;
        return HttpResponse.json(buildResultsResponse({ version: gets === 1 ? 1 : 3 }));
      }),
      http.post('*/results/graduate-attributes/recalculate', () =>
        HttpResponse.json(errorBody('CONFLICT'), { status: 409 }),
      ),
    );
    const { result } = renderHook(
      () => ({
        query: useAttributeResults('2026-I'),
        recalculate: useRecalculateAttributeResults(),
      }),
      { wrapper: wrapperFor(createClient()) },
    );
    await waitFor(() => expect(result.current.query.data?.version).toBe(1));

    await act(async () => {
      await result.current.recalculate
        .mutateAsync({ semester: '2026-I', baseVersion: 1 })
        .catch(() => undefined);
    });

    await waitFor(() => expect(result.current.query.data?.version).toBe(3));
    expect(gets).toBe(2);
  });
});

describe('useAttributesBelowTarget (HU-062, T-062-11)', () => {
  it('stays idle while disabled and refetches after a recalculation', async () => {
    let belowTargetCalls = 0;
    server.use(
      http.get('*/results/graduate-attributes/below-target', ({ request }) => {
        expect(new URL(request.url).searchParams.get('semester')).toBe('2026-I');
        belowTargetCalls += 1;
        return HttpResponse.json(buildBelowTargetResponse({ version: belowTargetCalls }));
      }),
      http.post('*/results/graduate-attributes/recalculate', () =>
        HttpResponse.json(buildResultsResponse({ version: 2 })),
      ),
    );
    const client = createClient();
    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) => ({
        query: useAttributesBelowTarget('2026-I', enabled),
        recalculate: useRecalculateAttributeResults(),
      }),
      { wrapper: wrapperFor(client), initialProps: { enabled: false } },
    );
    expect(result.current.query.fetchStatus).toBe('idle');
    expect(belowTargetCalls).toBe(0);

    rerender({ enabled: true });
    await waitFor(() => expect(result.current.query.data?.version).toBe(1));

    await act(async () => {
      await result.current.recalculate.mutateAsync({ semester: '2026-I', baseVersion: 1 });
    });

    await waitFor(() => expect(result.current.query.data?.version).toBe(2));
    expect(belowTargetCalls).toBe(2);
  });
});

describe('useAttributeResults concurrency (HU-061, T-061-21)', () => {
  it('sends a single request for the same semester under StrictMode and repeated mounts', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    server.use(
      http.get('*/results/graduate-attributes', async () => {
        calls += 1;
        await gate;
        return HttpResponse.json(buildResultsResponse());
      }),
    );
    const client = createClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const hooks = Array.from({ length: 3 }, () =>
      renderHook(() => useAttributeResults('2026-I'), { wrapper }),
    );
    await waitFor(() => expect(calls).toBe(1));
    release();

    for (const hook of hooks) {
      await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
      expect(hook.result.current.data?.version).toBe(1);
    }
    expect(calls).toBe(1);
  });
});

describe('useAttributeHistory (HU-063, T-063-09)', () => {
  it('stays idle without an attribute and parses the series with the shared schema', async () => {
    let calls = 0;
    server.use(
      http.get('*/results/graduate-attributes/:attributeId/history', ({ params }) => {
        calls += 1;
        return HttpResponse.json(buildHistoryResponse({ attributeId: String(params.attributeId) }));
      }),
    );
    const { result, rerender } = renderHook(
      ({ id }: { id: string | undefined }) => useAttributeHistory(id),
      {
        wrapper: wrapperFor(createClient()),
        initialProps: { id: undefined as string | undefined },
      },
    );
    expect(result.current.fetchStatus).toBe('idle');
    expect(calls).toBe(0);

    rerender({ id: 'ag-7' });

    await waitFor(() => expect(result.current.data?.attributeId).toBe('ag-7'));
    expect(calls).toBe(1);
  });

  it('refetches after a recalculation', async () => {
    let calls = 0;
    server.use(
      http.get('*/results/graduate-attributes/:attributeId/history', () => {
        calls += 1;
        return HttpResponse.json(
          buildHistoryResponse({ attributeName: `Versión de lectura ${calls}` }),
        );
      }),
      http.post('*/results/graduate-attributes/recalculate', () =>
        HttpResponse.json(buildResultsResponse({ version: 2 })),
      ),
    );
    const { result } = renderHook(
      () => ({ query: useAttributeHistory('ag-1'), recalculate: useRecalculateAttributeResults() }),
      { wrapper: wrapperFor(createClient()) },
    );
    await waitFor(() =>
      expect(result.current.query.data?.attributeName).toBe('Versión de lectura 1'),
    );

    await act(async () => {
      await result.current.recalculate.mutateAsync({ semester: '2026-I', baseVersion: 1 });
    });

    await waitFor(() =>
      expect(result.current.query.data?.attributeName).toBe('Versión de lectura 2'),
    );
    expect(calls).toBe(2);
  });
});
