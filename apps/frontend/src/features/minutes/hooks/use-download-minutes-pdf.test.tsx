import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { useDownloadMinutesPdf } from './use-download-minutes-pdf';

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <StrictMode>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </StrictMode>
  );
  return { wrapper };
}

describe('useDownloadMinutesPdf (T-047-05)', () => {
  it('shares a single in-flight request for simultaneous download calls under StrictMode', async () => {
    let requests = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/minutes/min-1/pdf', async () => {
        requests += 1;
        await gate;
        return new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="acta-am-epis-01-2026-v1.pdf"',
          },
        });
      }),
    );

    const { wrapper } = createWrapper();
    const { result: first } = renderHook(() => useDownloadMinutesPdf(), { wrapper });
    const { result: second } = renderHook(() => useDownloadMinutesPdf(), { wrapper });

    let p1!: Promise<{ blob: Blob; fileName: string }>;
    let p2!: Promise<{ blob: Blob; fileName: string }>;
    act(() => {
      p1 = first.current.mutateAsync({ minutesId: 'min-1' });
      p2 = second.current.mutateAsync({ minutesId: 'min-1' });
    });

    await waitFor(() => expect(requests).toBe(1));
    release();

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(requests).toBe(1);
    expect(r1.fileName).toBe('acta-am-epis-01-2026-v1.pdf');
    expect(r2.fileName).toBe('acta-am-epis-01-2026-v1.pdf');
  });
});
