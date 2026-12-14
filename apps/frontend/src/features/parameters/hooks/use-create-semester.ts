import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { CreateSemesterRequest, ListSemestersResponse, SemesterDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { createSemester } from '../api/create-semester';
import { semesterKeys } from './semester-keys';
import { ONBOARDING_PROGRESS_REFRESH } from '@/features/onboarding';

export function useCreateSemester(): UseMutationResult<
  SemesterDto,
  ApiError,
  CreateSemesterRequest
> {
  const queryClient = useQueryClient();

  return useMutation<SemesterDto, ApiError, CreateSemesterRequest>({
    meta: ONBOARDING_PROGRESS_REFRESH,
    mutationFn: (body) => createSemester(body),
    retry: false,
    onSuccess: (created) => {
      queryClient.setQueryData<ListSemestersResponse>(semesterKeys.all, (prev) => {
        if (!prev) {
          return prev;
        }
        const withoutDuplicate = prev.items.filter((item) => item.id !== created.id);
        const items = [created, ...withoutDuplicate].sort((a, b) =>
          b.startDate.localeCompare(a.startDate),
        );
        return { items };
      });
      void queryClient.invalidateQueries({ queryKey: semesterKeys.all });
    },
  });
}
