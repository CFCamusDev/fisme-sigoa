export interface InvitationRecipient {
  readonly listMemberId: string;
  readonly fullName: string;
  readonly email: string | null;
}

export interface InvitationRecipientReader {
  listBySessionId(sessionId: string): Promise<readonly InvitationRecipient[]>;
  findMembersByIds(
    listMemberIds: readonly string[],
  ): Promise<ReadonlyMap<string, InvitationRecipient>>;
}
