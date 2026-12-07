import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { enrollmentKeys } from './enrollment-keys';
import { useChangeEnrollmentStatus } from './use-change-enrollment-status';
import { useEnrollments } from './use-enrollments';
import { useRegisterEnrollment } from './use-register-enrollment';

const SAMPLE_OFFERING = {
  id: 'off-1',
  course: { id: 'c-1', code: 'SI-101', name: 'Algoritmos', cycle: 1, credits: 4 },
  semester: { id: 'sem-1', code: '2026-I' },
  group: 'A',
  teacher: null,
  updatedAt: '2026-06-01T10:00:00.000Z',
};

const SAMPLE_ENROLLMENT = {
  id: 'enr-1',
  courseOfferingId: 'off-1',
  student: { id: 'stu-1', code: 'TST-0001', fullName: 'Estudiante 1 Prueba' },
  status: 'ACTIVE' as const,
  suggestedNotEvaluatedReason: null,
  updatedAt: '2026-06-01T10:00:00.000Z',
};

describe('enrollment query and mutation hooks', () => {
  it('fetches enrollments for an offering', async () => {
    server.use(
      http.get('*/course-offerings/off-1/enrollments', () =>
        HttpResponse.json({
          offering: SAMPLE_OFFERING,
          items: [SAMPLE_ENROLLMENT],
          total: 1,
          page: 1,
          pageSize: 20,
        }),
      ),
    );

    const queryClient = createTestQueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useEnrollments({ courseOfferingId: 'off-1' }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data?.items).toEqual([SAMPLE_ENROLLMENT]);
  });

  it('invalidates enrollmentKeys.byOffering on register and status change', async () => {
    server.use(
      http.post('*/course-offerings/off-1/enrollments', () =>
        HttpResponse.json(SAMPLE_ENROLLMENT, { status: 201 }),
      ),
      http.patch('*/enrollments/enr-1/status', () =>
        HttpResponse.json(
          { ...SAMPLE_ENROLLMENT, status: 'DISABLED', suggestedNotEvaluatedReason: 'DISABLED' },
          { status: 200 },
        ),
      ),
    );

    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result: registerResult } = renderHook(() => useRegisterEnrollment(), { wrapper });
    await act(async () => {
      await registerResult.current.mutateAsync({
        courseOfferingId: 'off-1',
        data: { code: 'TST-0001', fullName: 'Estudiante 1 Prueba' },
      });
    });

    await waitFor(() => expect(registerResult.current.isSuccess).toBe(true));
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: enrollmentKeys.byOffering('off-1'),
    });

    const { result: statusResult } = renderHook(() => useChangeEnrollmentStatus(), { wrapper });
    await act(async () => {
      await statusResult.current.mutateAsync({
        enrollmentId: 'enr-1',
        data: { status: 'DISABLED' },
      });
    });

    await waitFor(() => expect(statusResult.current.isSuccess).toBe(true));
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
  });
});
