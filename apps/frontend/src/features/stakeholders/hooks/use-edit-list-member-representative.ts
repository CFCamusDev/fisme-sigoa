import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import type { StakeholderListMemberDto } from '@sigoa/shared';
import type { ApiError } from '@/lib/api-error';
import { shareInFlight } from '@/lib/shared-in-flight';
import {
  editListMemberRepresentative,
  type EditListMemberRepresentativeInput,
} from '../api/edit-list-member-representative';
import { stakeholderListKeys } from './stakeholder-list-keys';

export function useEditListMemberRepresentative(): UseMutationResult<
  StakeholderListMemberDto,
  ApiError,
  EditListMemberRepresentativeInput
> {
  const queryClient = useQueryClient();

  return useMutation<StakeholderListMemberDto, ApiError, EditListMemberRepresentativeInput>({
    mutationFn: (input) =>
      shareInFlight(`edit-list-member-representative:${input.listId}:${input.memberId}`, () =>
        editListMemberRepresentative(input),
      ),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stakeholderListKeys.all });
    },
    onError: (error) => {
      if (error.status === 404 || error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: stakeholderListKeys.all });
      }
    },
  });
}
