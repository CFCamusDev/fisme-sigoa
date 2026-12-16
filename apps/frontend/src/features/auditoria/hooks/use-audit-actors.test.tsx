import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useAuditActors } from './use-audit-actors';

describe('useAuditActors (HU-096, T-096-46)', () => {
  it('fetches actors with search parameter', async () => {
    const queries: string[] = [];
    server.use(
      http.get('*/auditoria/actores', ({ request }) => {
        const url = new URL(request.url);
        queries.push(url.searchParams.get('search') ?? '');
        return HttpResponse.json({
          items: [{ id: 'user-1', name: 'Carlos Pérez' }],
        });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result, rerender } = renderHook(({ search }) => useAuditActors(search), {
      initialProps: { search: '' },
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.items).toEqual([{ id: 'user-1', name: 'Carlos Pérez' }]);

    act(() => {
      rerender({ search: 'Carlos' });
    });

    await waitFor(() => expect(queries).toContain('Carlos'));
  });
});
