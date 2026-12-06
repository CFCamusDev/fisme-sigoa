import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { useCourses } from './use-courses';

describe('useCourses', () => {
  it('loads the page and exposes empty and error states', async () => {
    const emptyPayload = {
      items: [],
      page: 1,
      pageSize: 20,
      total: 0,
    };

    server.use(http.get('*/study-plans/sp-1/courses', () => HttpResponse.json(emptyPayload)));

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useCourses({ studyPlanId: 'sp-1', page: 1 }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(emptyPayload);

    server.use(
      http.get('*/study-plans/sp-2/courses', () =>
        HttpResponse.json(
          { error: { code: 'FORBIDDEN', message: 'Sin permiso' } },
          { status: 403 },
        ),
      ),
    );

    const { result: errorResult } = renderHook(() => useCourses({ studyPlanId: 'sp-2' }), {
      wrapper,
    });

    await waitFor(() => expect(errorResult.current.isError).toBe(true));
    expect(errorResult.current.error?.status).toBe(403);
  });
});
