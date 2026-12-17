import type { SurveyResultItem, SurveyResultOpenAnswers } from '@sigoa/shared';
import { MinutesProgramMismatchError } from '../errors/minutes-program-mismatch-error.js';
import { MinutesWithoutExecutionsError } from '../errors/minutes-without-executions-error.js';
import {
  MINUTES_CONTENT_SCHEMA_VERSION,
  type MinutesContent,
  type MinutesSessionModality,
} from './minutes-content.js';

export interface MinutesSessionSource {
  readonly sessionDate: Date;
  readonly startTime: string;
  readonly modality: MinutesSessionModality;
  readonly meetingUrl: string | null;
  readonly recordingUrl: string | null;
  readonly convenedBy: string;
}

export interface MinutesExecutionSource {
  readonly programId: string;
  /** Nombre del proceso tal como se muestra al usuario. */
  readonly label: string;
}

export interface MinutesAttendeeSource {
  readonly name: string;
  readonly role: string | null;
}

export interface MinutesSurveySource {
  readonly surveyId: string;
  readonly title: string;
  readonly status?: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
  readonly minParticipation?: number;
  readonly closeReason?: string | null;
  readonly totalRespondents: number;
  readonly items: readonly SurveyResultItem[];
  readonly openAnswers: readonly SurveyResultOpenAnswers[];
}

export interface MinutesAssemblerSource {
  readonly session: MinutesSessionSource;
  readonly executions: readonly MinutesExecutionSource[];
  readonly attendees: readonly MinutesAttendeeSource[];
  readonly surveys: readonly MinutesSurveySource[];
}

export interface AssembledContribution {
  readonly kind: 'OPEN_QUESTION';
  readonly code: null;
  readonly heading: string;
  readonly text: string;
  readonly order: number;
}

export interface AssembledMinutes {
  readonly programId: string;
  readonly content: MinutesContent;
  readonly contributions: readonly AssembledContribution[];
}

function distinct(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function resolveProgramId(executions: readonly MinutesExecutionSource[]): string {
  const programIds = distinct(executions.map((execution) => execution.programId));
  const [first] = programIds;
  if (first === undefined) {
    throw new MinutesWithoutExecutionsError();
  }
  if (programIds.length > 1) {
    throw new MinutesProgramMismatchError();
  }
  return first;
}

function numberedAnswers(answers: readonly string[]): string {
  return answers.map((answer, index) => `${index + 1}. ${answer}`).join('\n');
}

/**
 * Prellena el acta (RF-042) a partir de la sesión, sus asistentes y los resultados ya calculados de sus
 * encuestas. Es una función pura: no lee la base de datos, el reloj ni calcula resultados.
 */
export function assembleMinutes(source: MinutesAssemblerSource): AssembledMinutes {
  const programId = resolveProgramId(source.executions);

  const agendaItems = [
    ...distinct(source.executions.map((execution) => execution.label)).map(
      (label) => `Proceso: ${label}`,
    ),
    ...source.surveys.map((survey) => `Resultados de la encuesta: ${survey.title}`),
  ];

  const contributions: AssembledContribution[] = [];
  for (const survey of source.surveys) {
    for (const open of survey.openAnswers) {
      const answers = open.answers.map((answer) => answer.trim()).filter((a) => a.length > 0);
      if (answers.length === 0) {
        continue;
      }
      contributions.push({
        kind: 'OPEN_QUESTION',
        code: null,
        heading: open.questionText,
        text: numberedAnswers(answers),
        order: contributions.length + 1,
      });
    }
  }

  return {
    programId,
    content: {
      schemaVersion: MINUTES_CONTENT_SCHEMA_VERSION,
      general: {
        sessionDate: source.session.sessionDate.toISOString().slice(0, 10),
        startTime: source.session.startTime,
        modality: source.session.modality,
        meetingUrl: source.session.meetingUrl,
        recordingUrl: source.session.recordingUrl,
        convenedBy: source.session.convenedBy,
      },
      agenda: agendaItems.map((item, index) => ({ number: index + 1, item })),
      attendees: source.attendees.map((attendee, index) => ({
        number: index + 1,
        name: attendee.name,
        role: attendee.role,
      })),
      results: source.surveys.map((survey) => {
        const isClosed = (survey.status ?? 'CLOSED') === 'CLOSED';
        const isEarlyClose =
          isClosed &&
          survey.minParticipation !== undefined &&
          survey.totalRespondents < survey.minParticipation;
        const trimmedReason = survey.closeReason?.trim();
        return {
          surveyId: survey.surveyId,
          surveyTitle: survey.title,
          totalRespondents: survey.totalRespondents,
          items: survey.items,
          ...(isEarlyClose
            ? {
                earlyClose: {
                  minRequired: survey.minParticipation!,
                  reason: trimmedReason ? trimmedReason : null,
                },
              }
            : {}),
        };
      }),
    },
    contributions,
  };
}
