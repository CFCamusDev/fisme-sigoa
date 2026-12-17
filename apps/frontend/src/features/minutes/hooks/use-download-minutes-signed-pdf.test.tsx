import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { useDownloadMinutesSignedPdf } from './use-download-minutes-signed-pdf';

describe('useDownloadMinutesSignedPdf (HU-096, T-096-31)', () => {
  it('shares one request for double clicks', async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.get('*/minutes/min-1/signed-pdf', async () => {
        calls += 1;
        await gate;
        return new HttpResponse(Buffer.from('%PDF-1.4\n% signed\n'), {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="acta-am-epis-01-2026-firmada.pdf"',
          },
        });
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useDownloadMinutesSignedPdf(), { wrapper });

    await act(async () => {
      const p1 = result.current.mutateAsync({ minutesId: 'min-1' });
      const p2 = result.current.mutateAsync({ minutesId: 'min-1' });
      release();
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.fileName).toBe('acta-am-epis-01-2026-firmada.pdf');
      expect(r2.fileName).toBe('acta-am-epis-01-2026-firmada.pdf');
    });

    expect(calls).toBe(1);
  });
});
