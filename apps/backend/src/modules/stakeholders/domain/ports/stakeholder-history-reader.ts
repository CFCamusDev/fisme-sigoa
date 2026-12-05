import type { StakeholderListType } from '../entities/stakeholder-list-enums.js';

export type ParticipationSessionModality = 'VIRTUAL' | 'IN_PERSON' | 'HYBRID';
export type ParticipationResponseChannel = 'INVITATION' | 'SESSION_LINK';
export type ParticipationMinutesStatus = 'DRAFT' | 'IN_REVIEW' | 'SIGNED';

/** Lista del Anexo 3 en la que figura el constituyente (año propio de la lista). */
export interface ParticipationList {
  readonly listId: string;
  readonly type: StakeholderListType;
  readonly year: number;
  readonly studyPlanNumber: string | null;
  readonly version: string | null;
  readonly position: string | null;
}

/** Sesión en la que se marcó su asistencia. */
export interface ParticipationSession {
  readonly sessionId: string;
  readonly sessionDate: Date;
  readonly startTime: string;
  readonly modality: ParticipationSessionModality;
  readonly stakeholderType: StakeholderListType;
  readonly position: string | null;
}

/** Encuesta que respondió; nunca lleva las respuestas (RNF-012). */
export interface ParticipationSurvey {
  readonly surveyId: string;
  readonly title: string;
  readonly sessionId: string;
  readonly sessionDate: Date;
  readonly submittedAt: Date;
  readonly channel: ParticipationResponseChannel;
}

/** Acta de una sesión a la que asistió (la entidad llega con HU-042). */
export interface ParticipationMinutes {
  readonly minutesId: string;
  readonly number: string;
  readonly sessionId: string;
  readonly sessionDate: Date;
  readonly status: ParticipationMinutesStatus;
}

export interface StakeholderParticipation {
  readonly lists: readonly ParticipationList[];
  readonly sessions: readonly ParticipationSession[];
  readonly surveys: readonly ParticipationSurvey[];
  readonly minutes: readonly ParticipationMinutes[];
}

/** Lectura transversal del historial de participación (HU-024, RF-024, RS-037). */
export interface StakeholderHistoryReader {
  findParticipation(stakeholderId: string): Promise<StakeholderParticipation>;
}
