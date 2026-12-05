import {
  stakeholderListMemberDtoSchema,
  type EditListMemberRepresentativeRequest,
  type StakeholderListMemberDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export type EditListMemberRepresentativeInput = EditListMemberRepresentativeRequest & {
  readonly listId: string;
  readonly memberId: string;
};

/** Actualiza el representante legal y su DNI para un miembro de lista de Empleadores. */
export async function editListMemberRepresentative(
  input: EditListMemberRepresentativeInput,
): Promise<StakeholderListMemberDto> {
  const { listId, memberId, ...body } = input;
  const response = await apiClient.patch<unknown>(
    `/stakeholder-lists/${listId}/members/${memberId}/representative`,
    body,
  );
  return stakeholderListMemberDtoSchema.parse(response.data);
}
