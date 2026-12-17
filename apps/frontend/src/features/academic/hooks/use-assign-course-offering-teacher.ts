import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { CourseOfferingDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import {
  assignCourseOfferingTeacher,
  type AssignCourseOfferingTeacherInput,
} from '../api/assign-course-offering-teacher';
import { courseOfferingKeys } from './course-offering-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export function useAssignCourseOfferingTeacher(): UseMutationResult<
  CourseOfferingDto,
  ApiError,
  AssignCourseOfferingTeacherInput
> {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: courseOfferingKeys.all });
    void queryClient.invalidateQueries({ queryKey: courseOfferingKeys.myCoursesAll });
  };

  return useMutation<CourseOfferingDto, ApiError, AssignCourseOfferingTeacherInput>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (input) => assignCourseOfferingTeacher(input),
    retry: false,
    onSuccess: () => {
      invalidate();
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        invalidate();
      }
    },
  });
}
