import { surveyResultPayloadSchema } from '@sigoa/shared';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  MinutesSource,
  MinutesSourceReader,
  MinutesSourceSurveyResult,
} from '../../domain/ports/minutes-source-reader.js';

const NO_CONVENER = 'Sin convocante registrado';

function nonEmptyOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function parseResult(
  row: { totalRespondents: number; payload: unknown } | null,
): MinutesSourceSurveyResult | null {
  if (!row) {
    return null;
  }
  const payload = surveyResultPayloadSchema.parse(row.payload);
  return {
    totalRespondents: row.totalRespondents,
    items: payload.items,
    openAnswers: payload.openAnswers,
  };
}

/**
 * Lee lo que el acta necesita de la sesión (HU-042, RF-042). Solo lectura y solo nombre y cargo de los
 * asistentes: nunca DNI, correo ni celular (Ley N.° 29733, AGENTS §6).
 */
export class PrismaMinutesSourceReader implements MinutesSourceReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async read(sessionId: string): Promise<MinutesSource | null> {
    const db = this.dbProvider.get();
    const session = await db.session.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        sessionDate: true,
        startTime: true,
        modality: true,
        meetingUrl: true,
        recordingUrl: true,
        createdBy: true,
        executions: {
          select: {
            processExecution: {
              select: {
                type: true,
                name: true,
                status: true,
                program: { select: { id: true, code: true } },
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        attendees: {
          select: { position: true, listMember: { select: { fullName: true, position: true } } },
        },
        surveys: {
          select: {
            id: true,
            title: true,
            status: true,
            minParticipation: true,
            closeReason: true,
            result: { select: { totalRespondents: true, payload: true } },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!session) {
      return null;
    }

    const convener = await db.user.findUnique({
      where: { id: session.createdBy },
      select: { names: true, firstSurname: true, secondSurname: true },
    });
    const convenedBy = convener
      ? [convener.names, convener.firstSurname, convener.secondSurname]
          .map((part) => nonEmptyOrNull(part))
          .filter((part): part is string => part !== null)
          .join(' ')
      : NO_CONVENER;

    const attendees = session.attendees
      .map((attendee) => ({
        name: attendee.listMember.fullName,
        role: nonEmptyOrNull(attendee.position) ?? nonEmptyOrNull(attendee.listMember.position),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));

    return {
      sessionId: session.id,
      session: {
        sessionDate: session.sessionDate,
        startTime: session.startTime,
        modality: session.modality,
        meetingUrl: nonEmptyOrNull(session.meetingUrl),
        recordingUrl: nonEmptyOrNull(session.recordingUrl),
        convenedBy: convenedBy || NO_CONVENER,
      },
      executions: session.executions.map(({ processExecution }) => ({
        programId: processExecution.program.id,
        programCode: processExecution.program.code,
        processType: processExecution.type,
        name: processExecution.name,
        status: processExecution.status,
      })),
      attendees,
      surveys: session.surveys.map((survey) => ({
        surveyId: survey.id,
        title: survey.title,
        status: survey.status,
        minParticipation: survey.minParticipation,
        closeReason: nonEmptyOrNull(survey.closeReason),
        result: parseResult(survey.result),
      })),
    };
  }
}
