import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { makeMinutes } from '../test/minutes-fixtures';
import { useMinutesById } from './use-minutes-by-id';

function wrapperFor() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe('useMinutesById (HU-046, INC-3)', () => {
  it('loads a voided original by id', async () => {
    server.use(
      http.get('*/minutes/min-1', () =>
        HttpResponse.json(makeMinutes({ status: 'VOIDED', replacedByMinutesId: 'min-2' })),
      ),
    );

    const { result } = renderHook(() => useMinutesById('min-1'), { wrapper: wrapperFor() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.replacedByMinutesId).toBe('min-2');
  });

  it('does not request anything without an id', () => {
    const { result } = renderHook(() => useMinutesById(undefined), { wrapper: wrapperFor() });

    expect(result.current.fetchStatus).toBe('idle');
  });

  it('exposes the error for unknown minutes', async () => {
    server.use(
      http.get('*/minutes/missing', () =>
        HttpResponse.json({ error: { code: 'NOT_FOUND', message: 'No existe.' } }, { status: 404 }),
      ),
    );

    const { result } = renderHook(() => useMinutesById('missing'), { wrapper: wrapperFor() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.status).toBe(404);
  });
});
