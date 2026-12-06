import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test/msw/server';
import { createTestQueryClient } from '@/test/render';
import { courseOfferingKeys } from './course-offering-keys';
import { useAssignCourseOfferingTeacher } from './use-assign-course-offering-teacher';
import { useAssignableTeachers } from './use-assignable-teachers';
import { useCourseOfferings } from './use-course-offerings';
import { useMyCourses } from './use-my-courses';
import { useOpenCourseOffering } from './use-open-course-offering';

const SAMPLE_OFFERING = {
  id: 'off-1',
  course: {
    id: 'course-1',
    code: 'SI-301',
    name: 'Gobierno de TI',
    cycle: 6,
    credits: 4,
  },
  semester: { id: 'sem-1', code: '2026-II' },
  group: 'A',
  teacher: { id: 'teacher-1', fullName: 'Ana Torres' },
  updatedAt: '2026-08-01T10:00:00.000Z',
};

describe('course offering hooks', () => {
  it('fetches course offerings, my courses and assignable teachers', async () => {
    server.use(
      http.get('*/course-offerings', () =>
        HttpResponse.json({ items: [SAMPLE_OFFERING], total: 1, page: 1, pageSize: 20 }),
      ),
      http.get('*/my-courses', () =>
        HttpResponse.json({ items: [SAMPLE_OFFERING], total: 1, page: 1, pageSize: 20 }),
      ),
      http.get('*/course-offerings/teachers', () =>
        HttpResponse.json({
          items: [{ id: 'teacher-1', fullName: 'Ana Torres' }],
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

    const offerings = renderHook(() => useCourseOfferings({ semesterId: 'sem-1' }), { wrapper });
    const myCourses = renderHook(() => useMyCourses(), { wrapper });
    const teachers = renderHook(() => useAssignableTeachers(), { wrapper });

    await waitFor(() => expect(offerings.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(myCourses.result.current.isSuccess).toBe(true));
    await waitFor(() => expect(teachers.result.current.isSuccess).toBe(true));

    expect(offerings.result.current.data?.total).toBe(1);
    expect(myCourses.result.current.data?.items[0]?.course.name).toBe('Gobierno de TI');
    expect(teachers.result.current.data?.items[0]?.fullName).toBe('Ana Torres');
  });

  it('invalidates semester offerings and my courses on open and assign mutations', async () => {
    server.use(
      http.post('*/course-offerings', () => HttpResponse.json(SAMPLE_OFFERING, { status: 201 })),
      http.patch('*/course-offerings/off-1/teacher', () => HttpResponse.json(SAMPLE_OFFERING)),
    );

    const queryClient = createTestQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const openHook = renderHook(() => useOpenCourseOffering(), { wrapper });
    await act(async () => {
      await openHook.result.current.mutateAsync({
        courseId: 'course-1',
        semesterId: 'sem-1',
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: courseOfferingKeys.bySemester('sem-1'),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: courseOfferingKeys.myCoursesAll,
    });

    invalidateSpy.mockClear();

    const assignHook = renderHook(() => useAssignCourseOfferingTeacher(), { wrapper });
    await act(async () => {
      await assignHook.result.current.mutateAsync({
        courseOfferingId: 'off-1',
        data: { teacherId: 'teacher-1' },
      });
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: courseOfferingKeys.all,
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: courseOfferingKeys.myCoursesAll,
    });
  });
});
