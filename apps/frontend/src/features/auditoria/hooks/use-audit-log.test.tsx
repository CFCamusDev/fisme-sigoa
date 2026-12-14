import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { useAuditLog } from './use-audit-log';
import { useVerifyAudit } from './use-verify-audit';

const page = {
  items: [
    {
      id: 'a1',
      sequence: '2',
      occurredAt: '2026-12-10T15:00:00.000Z',
      actor: 'user-a',
      actorName: null,
      ip: null,
      requestId: null,
      action: 'UPDATE',
      entity: 'Parameter',
      entityId: 'p-1',
      entityLabel: null,
      before: { value: 1 },
      after: { value: 2 },
      previousHash: 'p'.repeat(64),
      hash: 'h'.repeat(64),
    },
  ],
  page: 1,
  pageSize: 20,
  total: 1,
};

function wrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe('useAuditLog (HU-071, T-071-09)', () => {
  it('loads the audit log and sends only the filters that have a value', async () => {
    let received = '';
    server.use(
      http.get('*/auditoria', ({ request }) => {
        received = new URL(request.url).search;
        return HttpResponse.json(page);
      }),
    );

    const { result } = renderHook(
      () => useAuditLog({ actor: 'user-a', entity: '', action: 'UPDATE', page: 2 }),
      { wrapper: wrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.items[0]?.after).toEqual({ value: 2 });
    expect(received).toBe('?actor=user-a&action=UPDATE&page=2');
  });

  it('exposes the API error when the user has no permission', async () => {
    server.use(
      http.get('*/auditoria', () =>
        HttpResponse.json(
          { error: { code: 'FORBIDDEN', message: 'No tienes permiso para realizar esta acción.' } },
          { status: 403 },
        ),
      ),
    );

    const { result } = renderHook(() => useAuditLog(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.status).toBe(403);
  });
});

describe('useVerifyAudit (HU-071, T-071-09)', () => {
  it('posts the verification without a body and returns the result', async () => {
    let calls = 0;
    server.use(
      http.post('*/auditoria/verificar', () => {
        calls += 1;
        return HttpResponse.json({
          valid: false,
          checked: 3,
          verifiedAt: '2026-12-10T15:00:00.000Z',
          firstInvalid: { sequence: '4', reason: 'HASH_MISMATCH' },
        });
      }),
    );

    const { result } = renderHook(() => useVerifyAudit(), { wrapper: wrapper() });
    await act(async () => {
      await result.current.mutateAsync();
    });

    expect(calls).toBe(1);
    expect(result.current.data?.firstInvalid).toEqual({ sequence: '4', reason: 'HASH_MISMATCH' });
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });
});
