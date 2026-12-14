import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useCloseImprovementPlan } from './use-close-improvement-plan';

function createGate() {
  let release: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { opened, release };
}

describe('useCloseImprovementPlan (HU-096, T-096-13)', () => {
  it('shares one request for concurrent callers', async () => {
    let calls = 0;
    const gate = createGate();
    server.use(
      http.post('*/improvement-plans/plan-1/close', async () => {
        calls += 1;
        await gate.opened;
        return HttpResponse.json({
          id: 'plan-1',
          programId: 'prog-1',
          year: 2027,
          status: 'CLOSED',
          resolutionId: 'res-1',
          submittedAt: '2027-04-05T12:00:00.000Z',
          approvedAt: '2027-04-06T12:00:00.000Z',
          actionCount: 1,
          createdAt: '2027-04-01T10:00:00.000Z',
        });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result: first } = renderHook(() => useCloseImprovementPlan('plan-1'), { wrapper });
    const { result: second } = renderHook(() => useCloseImprovementPlan('plan-1'), { wrapper });

    const both = Promise.all([first.current.mutateAsync(), second.current.mutateAsync()]);
    gate.release();
    const [r1, r2] = await both;

    expect(calls).toBe(1);
    expect(r1.status).toBe('CLOSED');
    expect(r2).toEqual(r1);
  });
});
