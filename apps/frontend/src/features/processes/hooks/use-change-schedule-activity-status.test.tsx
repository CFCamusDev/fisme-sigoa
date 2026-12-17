import { StrictMode } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { apiClient } from '@/lib/axios';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { processExecutionKeys } from './process-execution-keys';
import { scheduleKeys } from './schedule-keys';
import { useChangeScheduleActivityStatus } from './use-change-schedule-activity-status';
import { useSchedule } from './use-schedule';

const BASE_ACTIVITY = {
  id: 'act-1',
  processExecutionId: 'exec-1',
  number: 1,
  activity: 'Elaborar cronograma',
  responsible: 'Presidente',
  goal: 'Anexo 1',
  indicator: null,
  startDate: '2027-03-01',
  endDate: '2027-03-15',
  status: 'PENDING',
  actualEndDate: null,
  isOverdue: false,
  createdAt: '2027-03-01T10:00:00.000Z',
  updatedAt: '2027-03-01T10:00:00.000Z',
};

const IN_PROGRESS_ACTIVITY = {
  ...BASE_ACTIVITY,
  status: 'IN_PROGRESS',
  updatedAt: '2027-03-02T10:00:00.000Z',
};

describe('useChangeScheduleActivityStatus (HU-028, T-028-13)', () => {
  it('updates the cache', async () => {
    server.use(
      http.patch('*/schedule-activities/act-1/status', () =>
        HttpResponse.json(IN_PROGRESS_ACTIVITY),
      ),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    queryClient.setQueryData(scheduleKeys.detail('exec-1'), { items: [BASE_ACTIVITY] });

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useChangeScheduleActivityStatus('exec-1'), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        activityId: 'act-1',
        body: { status: 'IN_PROGRESS' },
      });
    });

    expect(queryClient.getQueryData(scheduleKeys.detail('exec-1'))).toEqual({
      items: [IN_PROGRESS_ACTIVITY],
    });
  });

  it('shares one request for simultaneous status changes', async () => {
    let patchCalls = 0;
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    server.use(
      http.patch('*/schedule-activities/act-1/status', async () => {
        patchCalls += 1;
        await gate;
        return HttpResponse.json(IN_PROGRESS_ACTIVITY);
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </StrictMode>
    );

    const { result } = renderHook(() => useChangeScheduleActivityStatus('exec-1'), { wrapper });

    await act(async () => {
      const firstPromise = result.current.mutateAsync({
        activityId: 'act-1',
        body: { status: 'IN_PROGRESS' },
      });
      const secondPromise = result.current.mutateAsync({
        activityId: 'act-1',
        body: { status: 'IN_PROGRESS' },
      });
      releaseGate();
      const [first, second] = await Promise.all([firstPromise, secondPromise]);
      expect(first).toEqual(second);
    });

    expect(patchCalls).toBe(1);
  });

  it('invalidates on 404 and 409', async () => {
    let getCalls = 0;
    let statusToReturn = 404;

    server.use(
      http.get('*/process-executions/exec-1/schedule', () => {
        getCalls += 1;
        return HttpResponse.json({ items: [BASE_ACTIVITY] });
      }),
      http.patch('*/schedule-activities/act-1/status', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'Error de estado' } },
          { status: statusToReturn },
        ),
      ),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    renderHook(() => useSchedule('exec-1'), { wrapper });
    await waitFor(() => expect(getCalls).toBe(1));

    const { result } = renderHook(() => useChangeScheduleActivityStatus('exec-1'), { wrapper });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ activityId: 'act-1', body: { status: 'IN_PROGRESS' } }),
      ).rejects.toThrow();
    });
    await waitFor(() => expect(getCalls).toBe(2));

    statusToReturn = 409;
    await act(async () => {
      await expect(
        result.current.mutateAsync({ activityId: 'act-1', body: { status: 'IN_PROGRESS' } }),
      ).rejects.toThrow();
    });
    await waitFor(() => expect(getCalls).toBe(3));
  });

  it('invalidates board, nextTransition and execution lists after changing activity status', async () => {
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
      http.patch('*/schedule-activities/act-1/status', () =>
        HttpResponse.json({ ...BASE_ACTIVITY, status: 'COMPLETED' }),
      ),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    queryClient.setQueryData(scheduleKeys.detail('exec-1'), { items: [BASE_ACTIVITY] });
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

    const { result } = renderHook(() => useChangeScheduleActivityStatus('exec-1'), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ activityId: 'act-1', body: { status: 'COMPLETED' } });
    });

    await waitFor(() => {
      expect(boardCalls).toBe(2);
      expect(transitionCalls).toBe(2);
      expect(listCalls).toBe(2);
    });
  });
});
