import type { EditListMemberRepresentativeRequest } from '@sigoa/shared';

export type EditListMemberRepresentativeCommand = EditListMemberRepresentativeRequest & {
  readonly listId: string;
  readonly memberId: string;
  readonly actorId: string;
  readonly ip?: string | null;
};
