import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  MinutesCommitteeInForce,
  MinutesCommitteeReader,
} from '../../domain/ports/minutes-committee-reader.js';

function toUtcDateOnly(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/**
 * Lee el Comité de Calidad del programa vigente en la fecha de la sesión (RS-034).
 * No importa el interior del módulo `quality-committee` (arquitectura hexagonal).
 */
export class PrismaMinutesCommitteeReader implements MinutesCommitteeReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findInForceForSession(
    programId: string,
    sessionId: string,
  ): Promise<MinutesCommitteeInForce | null> {
    const session = await this.dbProvider.get().session.findUnique({
      where: { id: sessionId },
      select: { sessionDate: true },
    });
    return session ? this.findInForce(programId, session.sessionDate) : null;
  }

  async findInForce(programId: string, sessionDate: Date): Promise<MinutesCommitteeInForce | null> {
    const dateOnly = toUtcDateOnly(sessionDate);
    const row = await this.dbProvider.get().qualityCommittee.findFirst({
      where: {
        programId,
        periodStart: { lte: dateOnly },
        periodEnd: { gte: dateOnly },
      },
      orderBy: { periodStart: 'desc' },
      include: {
        members: true,
      },
    });
    if (!row) {
      return null;
    }

    const members = [...row.members]
      .sort((a, b) => {
        if (a.position !== b.position) {
          return a.position === 'PRESIDENT' ? -1 : 1;
        }
        return a.fullName.localeCompare(b.fullName, 'es');
      })
      .map((member) => ({
        memberId: member.id,
        fullName: member.fullName,
        degree: member.degree,
        position: member.position,
        userId: member.userId,
      }));

    return {
      committeeId: row.id,
      members,
    };
  }
}
