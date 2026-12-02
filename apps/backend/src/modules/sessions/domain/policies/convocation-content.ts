import type { SessionModality } from '../entities/session-modality.js';
import {
  ConvocationSessionInPastError,
  ConvocationWithoutListError,
  ConvocationWithoutRecipientsError,
} from '../errors/index.js';

/** Zona horaria fija de la sesión: Lima (UTC-5), sin horario de verano (HU-083, D8). */
const LIMA_UTC_OFFSET = '-05:00';

export interface ConvocationSessionData {
  readonly sessionDate: string;
  readonly startTime: string;
  readonly modality: SessionModality;
  readonly meetingUrl: string | null;
}

/** Contenido que se comunica por correo. No contiene el enlace de grabación por construcción (RN-060). */
export type ConvocationContent = ConvocationSessionData;

export type ConvocationChangedField = 'sessionDate' | 'startTime' | 'modality' | 'meetingUrl';

export interface AssertConvocableInput {
  readonly listId: string | null;
  readonly eligibleWithEmailCount: number;
  readonly sessionDate: string;
  readonly startTime: string;
  readonly now: Date;
}

/**
 * La modalidad decide el contenido: presencial sin enlaces; virtual e híbrida con enlace de reunión.
 * Solo se copian los campos permitidos, de modo que el enlace de grabación nunca viaja.
 */
export function buildConvocationContent(session: ConvocationSessionData): ConvocationContent {
  return {
    sessionDate: session.sessionDate,
    startTime: session.startTime,
    modality: session.modality,
    meetingUrl: session.modality === 'IN_PERSON' ? null : session.meetingUrl,
  };
}

export function sessionStartsAt(sessionDate: string, startTime: string): Date {
  return new Date(`${sessionDate}T${startTime}:00${LIMA_UTC_OFFSET}`);
}

export function assertConvocable(input: AssertConvocableInput): void {
  if (input.listId === null) {
    throw new ConvocationWithoutListError();
  }
  if (input.eligibleWithEmailCount <= 0) {
    throw new ConvocationWithoutRecipientsError();
  }
  if (sessionStartsAt(input.sessionDate, input.startTime).getTime() <= input.now.getTime()) {
    throw new ConvocationSessionInPastError();
  }
}

/** Campos que cambiaron respecto de la instantánea de la última convocatoria; vacío = sin cambios. */
export function detectSessionChange(
  snapshot: ConvocationContent,
  current: ConvocationSessionData,
): readonly ConvocationChangedField[] {
  const next = buildConvocationContent(current);
  const changed: ConvocationChangedField[] = [];
  if (snapshot.sessionDate !== next.sessionDate) {
    changed.push('sessionDate');
  }
  if (snapshot.startTime !== next.startTime) {
    changed.push('startTime');
  }
  if (snapshot.modality !== next.modality) {
    changed.push('modality');
  }
  if (snapshot.meetingUrl !== next.meetingUrl) {
    changed.push('meetingUrl');
  }
  return changed;
}
