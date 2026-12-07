import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { EnrollmentDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import {
  changeEnrollmentStatus,
  type ChangeEnrollmentStatusInput,
} from '../api/change-enrollment-status';
import { enrollmentKeys } from './enrollment-keys';

export function useChangeEnrollmentStatus(): UseMutationResult<
  EnrollmentDto,
  ApiError,
  ChangeEnrollmentStatusInput
> {
  const queryClient = useQueryClient();

  return useMutation<EnrollmentDto, ApiError, ChangeEnrollmentStatusInput>({
    mutationFn: (input) => changeEnrollmentStatus(input),
    retry: false,
    onSuccess: (data) => {
      void queryClient.invalidateQueries({
        queryKey: enrollmentKeys.byOffering(data.courseOfferingId),
      });
    },
  });
}
