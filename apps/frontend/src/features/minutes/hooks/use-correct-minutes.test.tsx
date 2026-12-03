import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { makeMinutes } from '../test/minutes-fixtures';
import { minutesKeys } from './minutes-keys';
import { useCorrectMinutes } from './use-correct-minutes';

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <StrictMode>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </StrictMode>
  );
  return { queryClient, wrapper };
}

const correction = makeMinutes({
  id: 'min-2',
  correctedMinutesId: 'min-1',
  correctionReason: 'Fecha errónea',
});
const variables = () => ({ minutesId: 'min-1', body: { reason: 'Fecha errónea' } });

describe('useCorrectMinutes (HU-046, T-046-06)', () => {
  it('stores the correction in the session cache and refreshes the by-id queries', async () => {
    server.use(
      http.post('*/minutes/min-1/correct', () => HttpResponse.json(correction, { status: 201 })),
    );
    const { queryClient, wrapper } = createWrapper();
    queryClient.setQueryData(minutesKeys.byId('min-1'), makeMinutes({ status: 'SIGNED' }));

    const { result } = renderHook(() => useCorrectMinutes('sess-1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(variables());
    });

    expect(queryClient.getQueryData(minutesKeys.bySession('sess-1'))).toEqual(correction);
    expect(queryClient.getQueryState(minutesKeys.byId('min-1'))?.isInvalidated).toBe(true);
  });

  it('shares one in-flight request for simultaneous correct calls under StrictMode', async () => {
    let requests = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post('*/minutes/min-1/correct', async () => {
        requests += 1;
        await gate;
        return HttpResponse.json(correction, { status: 201 });
      }),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useCorrectMinutes('sess-1'), { wrapper });

    let calls!: Promise<unknown[]>;
    act(() => {
      calls = Promise.all([
        result.current.mutateAsync(variables()),
        result.current.mutateAsync(variables()),
        result.current.mutateAsync(variables()),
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

  it('invalidates the session and by-id minutes after a 409 conflict', async () => {
    server.use(
      http.post('*/minutes/min-1/correct', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'Ya tiene una corrección.' } },
          { status: 409 },
        ),
      ),
    );
    const { queryClient, wrapper } = createWrapper();
    queryClient.setQueryData(minutesKeys.bySession('sess-1'), makeMinutes({ status: 'SIGNED' }));
    queryClient.setQueryData(minutesKeys.byId('min-1'), makeMinutes({ status: 'SIGNED' }));
    const { result } = renderHook(() => useCorrectMinutes('sess-1'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(variables()).catch(() => undefined);
    });

    expect(result.current.error?.status).toBe(409);
    expect(queryClient.getQueryState(minutesKeys.bySession('sess-1'))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(minutesKeys.byId('min-1'))?.isInvalidated).toBe(true);
  });
});
