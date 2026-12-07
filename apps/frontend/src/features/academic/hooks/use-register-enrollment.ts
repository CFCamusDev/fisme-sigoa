import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { EnrollmentDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { registerEnrollment, type RegisterEnrollmentInput } from '../api/register-enrollment';
import { enrollmentKeys } from './enrollment-keys';

export function useRegisterEnrollment(): UseMutationResult<
  EnrollmentDto,
  ApiError,
  RegisterEnrollmentInput
> {
  const queryClient = useQueryClient();

  return useMutation<EnrollmentDto, ApiError, RegisterEnrollmentInput>({
    mutationFn: (input) => registerEnrollment(input),
    retry: false,
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({
        queryKey: enrollmentKeys.byOffering(variables.courseOfferingId),
      });
    },
  });
}
