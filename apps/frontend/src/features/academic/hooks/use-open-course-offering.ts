import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { CourseOfferingDto, OpenCourseOfferingRequest } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { openCourseOffering } from '../api/open-course-offering';
import { courseOfferingKeys } from './course-offering-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export function useOpenCourseOffering(): UseMutationResult<
  CourseOfferingDto,
  ApiError,
  OpenCourseOfferingRequest
> {
  const queryClient = useQueryClient();

  const invalidate = (semesterId: string) => {
    void queryClient.invalidateQueries({
      queryKey: courseOfferingKeys.bySemester(semesterId),
    });
    void queryClient.invalidateQueries({
      queryKey: courseOfferingKeys.myCoursesAll,
    });
  };

  return useMutation<CourseOfferingDto, ApiError, OpenCourseOfferingRequest>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (data) => openCourseOffering(data),
    retry: false,
    onSuccess: (_data, variables) => {
      invalidate(variables.semesterId);
    },
    onError: (error, variables) => {
      if (error.status === 404 || error.status === 409) {
        invalidate(variables.semesterId);
      }
    },
  });
}
