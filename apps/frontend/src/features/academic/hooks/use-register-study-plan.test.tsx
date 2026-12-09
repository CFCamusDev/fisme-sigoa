import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useRegisterStudyPlan } from './use-register-study-plan';
import { useStudyPlans } from './use-study-plans';

const SAMPLE_PLAN = {
  id: 'sp-1',
  curriculumNumber: 4,
  version: 1,
  status: 'CURRENT' as const,
  createdAt: '2026-05-10T10:00:00.000Z',
  updatedAt: '2026-05-10T10:00:00.000Z',
};

describe('useRegisterStudyPlan', () => {
  it('sends a single request for simultaneous submissions', async () => {
    let postCalls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    server.use(
      http.post('*/study-plans', async () => {
        postCalls += 1;
        await gate;
        return HttpResponse.json(SAMPLE_PLAN, { status: 201 });
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const { result } = renderHook(() => useRegisterStudyPlan(), { wrapper });
    const payload = { curriculumNumber: 4, version: 1, makeCurrent: true };

    await act(async () => {
      const pending = Promise.all([
        result.current.mutateAsync(payload),
        result.current.mutateAsync(payload),
      ]);
      release();
      const [first, second] = await pending;
      expect(first).toEqual(second);
    });

    expect(postCalls).toBe(1);
  });

  it('invalidates the list on success', async () => {
    let listCalls = 0;
    server.use(
      http.get('*/study-plans', () => {
        listCalls += 1;
        return HttpResponse.json({ items: [], page: 1, pageSize: 10, total: 0 });
      }),
      http.post('*/study-plans', () => HttpResponse.json(SAMPLE_PLAN, { status: 201 })),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const listHook = renderHook(() => useStudyPlans(), { wrapper });
    await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));
    expect(listCalls).toBe(1);

    const mutationHook = renderHook(() => useRegisterStudyPlan(), { wrapper });
    await act(async () => {
      await mutationHook.result.current.mutateAsync({
        curriculumNumber: 4,
        version: 1,
        makeCurrent: true,
      });
    });

    await waitFor(() => expect(listCalls).toBe(2));
  });

  it('invalidates the list on 409', async () => {
    let listCalls = 0;
    server.use(
      http.get('*/study-plans', () => {
        listCalls += 1;
        return HttpResponse.json({ items: [SAMPLE_PLAN], page: 1, pageSize: 10, total: 1 });
      }),
      http.post('*/study-plans', () =>
        HttpResponse.json({ error: { code: 'CONFLICT', message: 'Duplicado' } }, { status: 409 }),
      ),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const listHook = renderHook(() => useStudyPlans(), { wrapper });
    await waitFor(() => expect(listHook.result.current.isSuccess).toBe(true));
    expect(listCalls).toBe(1);

    const mutationHook = renderHook(() => useRegisterStudyPlan(), { wrapper });
    await act(async () => {
      await expect(
        mutationHook.result.current.mutateAsync({
          curriculumNumber: 4,
          version: 1,
          makeCurrent: true,
        }),
      ).rejects.toBeDefined();
    });

    await waitFor(() => expect(listCalls).toBe(2));
  });
});
