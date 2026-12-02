import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  ConvocationRecipientCandidate,
  SessionConvocationRecipientReader,
} from '../../domain/ports/session-convocation-recipient-reader.js';

export class PrismaSessionConvocationRecipientReader implements SessionConvocationRecipientReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async listEligible(sessionId: string): Promise<readonly ConvocationRecipientCandidate[]> {
    const members = await this.dbProvider.get().stakeholderListMember.findMany({
      where: {
        stakeholder: { status: 'ACTIVE' },
        list: { sessions: { some: { id: sessionId } } },
      },
      select: { id: true, fullName: true, email: true },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    });

    return members.map((member) => {
      const email = member.email?.trim() ?? '';
      return {
        listMemberId: member.id,
        fullName: member.fullName,
        email: email.length > 0 ? email : null,
      };
    });
  }
}
