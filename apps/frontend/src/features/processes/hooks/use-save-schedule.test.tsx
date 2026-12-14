import { StrictMode } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { apiClient } from '@/lib/axios';
import { server } from '@/test/msw/server';
import { processExecutionKeys } from './process-execution-keys';
import { scheduleKeys } from './schedule-keys';
import { useSaveSchedule } from './use-save-schedule';

const SAMPLE_RESPONSE = {
  items: [
    {
      id: 'act-1',
      processExecutionId: 'exec-1',
      number: 1,
      activity: 'Actividad guardada',
      responsible: 'Presidente',
      goal: null,
      indicator: null,
      startDate: null,
      endDate: null,
      status: 'PENDING',
      actualEndDate: null,
      isOverdue: false,
      createdAt: '2027-03-01T10:00:00.000Z',
      updatedAt: '2027-03-01T10:00:00.000Z',
    },
  ],
};

describe('useSaveSchedule (HU-028, T-028-13)', () => {
  it('updates the cache', async () => {
    server.use(
      http.put('*/process-executions/exec-1/schedule', () => HttpResponse.json(SAMPLE_RESPONSE)),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useSaveSchedule('exec-1'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        activities: [{ activity: 'Actividad guardada', responsible: 'Presidente' }],
      });
    });

    expect(queryClient.getQueryData(scheduleKeys.detail('exec-1'))).toEqual(SAMPLE_RESPONSE);
  });

  it('shares one request for the same body', async () => {
    let putCalls = 0;
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    server.use(
      http.put('*/process-executions/exec-1/schedule', async () => {
        putCalls += 1;
        await gate;
        return HttpResponse.json(SAMPLE_RESPONSE);
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const { result } = renderHook(() => useSaveSchedule('exec-1'), { wrapper });
    const payload = {
      activities: [{ activity: 'Actividad guardada', responsible: 'Presidente' }],
    };

    await act(async () => {
      const firstPromise = result.current.mutateAsync(payload);
      const secondPromise = result.current.mutateAsync(payload);
      releaseGate();
      const [first, second] = await Promise.all([firstPromise, secondPromise]);
      expect(first).toEqual(second);
    });

    expect(putCalls).toBe(1);
  });

  it('invalidates board, nextTransition and execution lists after saving', async () => {
    let boardCalls = 0;
    let transitionCalls = 0;
    let listCalls = 0;

    server.use(
      http.get('*/process-executions/exec-1/board', () => {
        boardCalls += 1;
        return HttpResponse.json({ id: 'exec-1' });
      }),
      http.get('*/process-executions/exec-1/next-transition', () => {
        transitionCalls += 1;
        return HttpResponse.json({ canTransition: true });
      }),
      http.get('*/process-executions', () => {
        listCalls += 1;
        return HttpResponse.json({ items: [], total: 0 });
      }),
      http.put('*/process-executions/exec-1/schedule', () => HttpResponse.json(SAMPLE_RESPONSE)),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    renderHook(
      () => {
        useQuery({
          queryKey: processExecutionKeys.board('exec-1'),
          queryFn: async () => (await apiClient.get('/process-executions/exec-1/board')).data,
        });
        useQuery({
          queryKey: processExecutionKeys.nextTransition('exec-1'),
          queryFn: async () =>
            (await apiClient.get('/process-executions/exec-1/next-transition')).data,
        });
        useQuery({
          queryKey: processExecutionKeys.list({ page: 1, pageSize: 20 }),
          queryFn: async () => (await apiClient.get('/process-executions')).data,
        });
      },
      { wrapper },
    );

    await waitFor(() => {
      expect(boardCalls).toBe(1);
      expect(transitionCalls).toBe(1);
      expect(listCalls).toBe(1);
    });

    const { result } = renderHook(() => useSaveSchedule('exec-1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({
        activities: [{ activity: 'Actividad guardada', responsible: 'Presidente' }],
      });
    });

    await waitFor(() => {
      expect(boardCalls).toBe(2);
      expect(transitionCalls).toBe(2);
      expect(listCalls).toBe(2);
    });
  });
});
