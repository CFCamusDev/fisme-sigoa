import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  InvitationRecipient,
  InvitationRecipientReader,
} from '../../domain/ports/invitation-recipient-reader.js';

export class PrismaInvitationRecipientReader implements InvitationRecipientReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async listBySessionId(sessionId: string): Promise<readonly InvitationRecipient[]> {
    const session = await this.dbProvider.get().session.findUnique({
      where: { id: sessionId },
      select: {
        stakeholderList: {
          select: {
            members: {
              select: {
                id: true,
                fullName: true,
                email: true,
              },
              orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
            },
          },
        },
      },
    });

    if (!session?.stakeholderList) {
      return [];
    }

    return session.stakeholderList.members.map((member) => ({
      listMemberId: member.id,
      fullName: member.fullName,
      email: member.email,
    }));
  }

  async findMembersByIds(
    listMemberIds: readonly string[],
  ): Promise<ReadonlyMap<string, InvitationRecipient>> {
    if (listMemberIds.length === 0) {
      return new Map();
    }

    const members = await this.dbProvider.get().stakeholderListMember.findMany({
      where: { id: { in: [...listMemberIds] } },
      select: {
        id: true,
        fullName: true,
        email: true,
      },
    });

    const result = new Map<string, InvitationRecipient>();
    for (const member of members) {
      result.set(member.id, {
        listMemberId: member.id,
        fullName: member.fullName,
        email: member.email,
      });
    }
    return result;
  }
}
