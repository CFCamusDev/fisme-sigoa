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
   * Actas de las sesiones a las que asistió. La entidad Acta llega con HU-042: hasta entonces
   * no existe la tabla y el historial no tiene actas que listar.
   */
  private listMinutes(_stakeholderId: string): Promise<readonly ParticipationMinutes[]> {
    return Promise.resolve([]);
  }
}
