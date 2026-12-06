import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useMarkStudyPlanCurrent } from './use-mark-study-plan-current';
import { useStudyPlans } from './use-study-plans';

const SAMPLE_PLAN = {
  id: 'sp-2',
  curriculumNumber: 5,
  version: 1,
  status: 'CURRENT' as const,
  createdAt: '2026-05-10T10:00:00.000Z',
  updatedAt: '2026-05-12T12:00:00.000Z',
};

describe('useMarkStudyPlanCurrent', () => {
  it('sends a single request for simultaneous calls', async () => {
    let postCalls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.post('*/study-plans/sp-2/current', async () => {
        postCalls += 1;
        await gate;
        return HttpResponse.json(SAMPLE_PLAN, { status: 200 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const { result } = renderHook(() => useMarkStudyPlanCurrent(), { wrapper });

    await act(async () => {
      const pending = Promise.all([
        result.current.mutateAsync('sp-2'),
        result.current.mutateAsync('sp-2'),
      ]);
      release();
      const [first, second] = await pending;
      expect(first).toEqual(second);
    });

    expect(postCalls).toBe(1);
  });

  it('invalidates the list on success and on 404', async () => {
    let listCalls = 0;
    let shouldNotFound = false;

    server.use(
      http.get('*/study-plans', () => {
        listCalls += 1;
        return HttpResponse.json({ items: [SAMPLE_PLAN], page: 1, pageSize: 10, total: 1 });
      }),
      http.post('*/study-plans/sp-2/current', () => {
        if (shouldNotFound) {
          return HttpResponse.json(
            { error: { code: 'NOT_FOUND', message: 'No encontrado' } },
            { status: 404 },
          );
        }
        return HttpResponse.json(SAMPLE_PLAN, { status: 200 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const listHook = renderHook(() => useStudyPlans(), { wrapper });
    await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));
    expect(listCalls).toBe(1);

    const mutationHook = renderHook(() => useMarkStudyPlanCurrent(), { wrapper });
    await act(async () => {
      await mutationHook.result.current.mutateAsync('sp-2');
    });
    await waitFor(() => expect(listCalls).toBe(2));

    shouldNotFound = true;
    await act(async () => {
      await expect(mutationHook.result.current.mutateAsync('sp-2')).rejects.toBeDefined();
    });
    await waitFor(() => expect(listCalls).toBe(3));
  });
});
