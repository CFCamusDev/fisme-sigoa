import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { courseKeys } from './course-keys';
import { useRegisterCourse } from './use-register-course';

describe('useRegisterCourse', () => {
  it('invalidates the courses list after saving', async () => {
    server.use(
      http.post('*/study-plans/sp-1/courses', () =>
        HttpResponse.json(
          {
            id: 'course-1',
            cycle: 1,
            code: 'SI-101',
            name: 'Algoritmos',
            credits: 4,
            createdAt: '2026-05-10T10:00:00.000Z',
          },
          { status: 201 },
        ),
      ),
    );

    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useRegisterCourse(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        studyPlanId: 'sp-1',
        data: { cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 },
      });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: courseKeys.byPlan('sp-1'),
    });
  });
});
