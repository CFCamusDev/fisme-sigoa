import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { CourseDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { registerCourse, type RegisterCourseInput } from '../api/register-course';
import { courseKeys } from './course-keys';

export function useRegisterCourse(): UseMutationResult<CourseDto, ApiError, RegisterCourseInput> {
  const queryClient = useQueryClient();

  return useMutation<CourseDto, ApiError, RegisterCourseInput>({
    mutationFn: (input) => registerCourse(input),
    retry: false,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: courseKeys.byPlan(variables.studyPlanId) });
    },
    onError: (error, variables) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: courseKeys.byPlan(variables.studyPlanId) });
      }
    },
  });
}
