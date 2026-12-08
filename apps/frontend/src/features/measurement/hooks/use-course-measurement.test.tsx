import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useCourseMeasurement } from './use-course-measurement';

describe('useCourseMeasurement', () => {
  it('loads and parses the course measurement detail', async () => {
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () =>
        HttpResponse.json({
          courseOffering: { id: 'co-1', courseName: 'Sistemas', semesterCode: '2026-2' },
          instrument: {
            id: 'inst-1',
            type: 'RUBRIC',
            title: 'Rúbrica',
            version: 1,
            status: 'APPROVED',
            maxScore: 20,
            criteria: [],
            indicators: [],
          },
          measurement: {
            id: 'meas-1',
            courseOfferingId: 'co-1',
            instrumentId: 'inst-1',
            status: 'IN_PROGRESS',
            createdAt: '2026-12-08T10:00:00.000Z',
          },
          threshold: 14,
          records: [],
        }),
      ),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useCourseMeasurement('co-1', 'inst-1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.measurement.id).toBe('meas-1');
    expect(result.current.data?.threshold).toBe(14);
  });

  it('does not retry on 404 when measurement has not started', async () => {
    let calls = 0;
    server.use(
      http.get('*/course-offerings/co-1/instruments/inst-1/measurement', () => {
        calls += 1;
        return HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'No iniciada', requestId: 'req-1' } },
          { status: 404 },
        );
      }),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useCourseMeasurement('co-1', 'inst-1'), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.status).toBe(404);
    expect(calls).toBe(1);
  });
});
