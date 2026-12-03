import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  ParticipationMinutes,
  StakeholderHistoryReader,
  StakeholderParticipation,
} from '../../domain/ports/stakeholder-history-reader.js';

function nonEmptyOrNull(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Lee la participación del constituyente (listas, asistencias y encuestas respondidas) con
 * consultas acotadas por `stakeholderId` sobre índices existentes (HU-024, RF-024, RS-037).
 */
export class PrismaStakeholderHistoryReader implements StakeholderHistoryReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findParticipation(stakeholderId: string): Promise<StakeholderParticipation> {
    const db = this.dbProvider.get();

    const [members, attendances, responses, minutes] = await Promise.all([
      db.stakeholderListMember.findMany({
        where: { stakeholderId },
        select: {
          position: true,
          list: {
            select: { id: true, type: true, year: true, studyPlanNumber: true, version: true },
          },
        },
      }),
      db.attendee.findMany({
        where: { listMember: { stakeholderId } },
        select: {
          position: true,
          session: {
            select: {
              id: true,
              sessionDate: true,
              startTime: true,
              modality: true,
              stakeholderType: true,
            },
          },
        },
      }),
      db.surveyResponse.findMany({
        where: { listMember: { stakeholderId } },
        select: {
          submittedAt: true,
          channel: true,
          survey: {
            select: {
              id: true,
              title: true,
              session: { select: { id: true, sessionDate: true } },
            },
          },
        },
      }),
      this.listMinutes(stakeholderId),
    ]);

    return {
      lists: members.map((member) => ({
        listId: member.list.id,
        type: member.list.type,
        year: member.list.year,
        studyPlanNumber: nonEmptyOrNull(member.list.studyPlanNumber),
        version: nonEmptyOrNull(member.list.version),
        position: nonEmptyOrNull(member.position),
      })),
      sessions: attendances.map((attendance) => ({
        sessionId: attendance.session.id,
        sessionDate: attendance.session.sessionDate,
        startTime: attendance.session.startTime,
        modality: attendance.session.modality,
        stakeholderType: attendance.session.stakeholderType,
        position: nonEmptyOrNull(attendance.position),
      })),
      surveys: responses.map((response) => ({
        surveyId: response.survey.id,
        title: response.survey.title,
        sessionId: response.survey.session.id,
        sessionDate: response.survey.session.sessionDate,
        submittedAt: response.submittedAt,
        channel: response.channel,
      })),
      minutes,
    };
  }

  /**
   * Actas vigentes (no anuladas) de las sesiones a las que asistió el constituyente (HU-042, RF-024).
   * Sin DNI ni correo: solo número, sesión y estado.
   */
  private async listMinutes(stakeholderId: string): Promise<readonly ParticipationMinutes[]> {
    const rows = await this.dbProvider.get().minutes.findMany({
      where: {
        status: { not: 'VOIDED' },
        session: { attendees: { some: { listMember: { stakeholderId } } } },
      },
      select: {
        id: true,
        number: true,
        status: true,
        session: { select: { id: true, sessionDate: true } },
      },
      orderBy: [{ session: { sessionDate: 'asc' } }, { number: 'asc' }],
    });
    return rows.flatMap((row) =>
      row.status === 'VOIDED'
        ? []
        : [
            {
              minutesId: row.id,
              number: row.number,
              sessionId: row.session.id,
              sessionDate: row.session.sessionDate,
              status: row.status,
            },
          ],
    );
  }
}
