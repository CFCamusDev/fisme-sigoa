import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { makeMinutes } from '../test/minutes-fixtures';
import { minutesKeys } from './minutes-keys';
import { useSignMinutes } from './use-sign-minutes';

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

const SIGNATURE = {
  signedAt: '2026-12-14T16:45:00.000Z',
  signedById: 'user-pres',
  sha256: 'a'.repeat(64),
  sizeBytes: 2048,
};

function pdf(): File {
  return new File(['%PDF-1.4\n'], 'acta-firmada.pdf', { type: 'application/pdf' });
}

const variables = () => ({
  minutesId: 'min-1',
  file: pdf(),
  expectedUpdatedAt: '2026-12-11T10:30:00.000Z',
});

describe('useSignMinutes (HU-045, T-045-06)', () => {
  it('stores the signed minutes in the session cache', async () => {
    const signed = makeMinutes({ status: 'SIGNED', signature: SIGNATURE });
    server.use(http.post('*/minutes/min-1/sign', () => HttpResponse.json(signed, { status: 201 })));
    const { queryClient, wrapper } = createWrapper();

    const { result } = renderHook(() => useSignMinutes('sess-1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(variables());
    });

    expect(queryClient.getQueryData(minutesKeys.bySession('sess-1'))).toEqual(signed);
  });

  it('shares one in-flight request for simultaneous sign calls under StrictMode', async () => {
    let requests = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post('*/minutes/min-1/sign', async () => {
        requests += 1;
        await gate;
        return HttpResponse.json(makeMinutes({ status: 'SIGNED', signature: SIGNATURE }), {
          status: 201,
        });
      }),
    );
    const { wrapper } = createWrapper();
    const { result } = renderHook(() => useSignMinutes('sess-1'), { wrapper });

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

  it('invalidates the session minutes after a 409 conflict', async () => {
    server.use(
      http.post('*/minutes/min-1/sign', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'El acta cambió.' } },
          { status: 409 },
        ),
      ),
    );
    const { queryClient, wrapper } = createWrapper();
    queryClient.setQueryData(minutesKeys.bySession('sess-1'), makeMinutes());
    const { result } = renderHook(() => useSignMinutes('sess-1'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync(variables()).catch(() => undefined);
    });

    expect(result.current.error?.status).toBe(409);
    expect(queryClient.getQueryState(minutesKeys.bySession('sess-1'))?.isInvalidated).toBe(true);
  });
});
