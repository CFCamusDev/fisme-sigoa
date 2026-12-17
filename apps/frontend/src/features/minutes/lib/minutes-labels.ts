import type {
  MinutesContributionKindValue,
  MinutesStatusValue,
  SessionModalityValue,
} from '@sigoa/shared';

export const MINUTES_STATUSES_WITH_FROZEN_EVIDENCE: readonly MinutesStatusValue[] = [
  'IN_REVIEW',
  'SIGNED',
  'VOIDED',
];

export const MINUTES_MODALITY_LABELS: Record<SessionModalityValue, string> = {
  VIRTUAL: 'Virtual',
  IN_PERSON: 'Presencial',
  HYBRID: 'Híbrida',
};

export const MINUTES_CONTRIBUTION_KIND_LABELS: Record<MinutesContributionKindValue, string> = {
  OE: 'Objetivo educacional',
  AG: 'Atributo del graduado',
  OPEN_QUESTION: 'Pregunta abierta',
};

const DATE_FORMATTER = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});
const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Lima',
});
const PERCENTAGE_FORMATTER = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });
const COUNT_FORMATTER = new Intl.NumberFormat('es-PE');

/** `aaaa-mm-dd` → `dd/mm/aaaa` sin desplazar el día por la zona horaria. */
export function formatMinutesDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map((part) => Number.parseInt(part, 10));
  if (!year || !month || !day) {
    return isoDate;
  }
  return DATE_FORMATTER.format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatMinutesDateTime(isoDateTime: string): string {
  const date = new Date(isoDateTime);
  return Number.isNaN(date.getTime()) ? isoDateTime : DATE_TIME_FORMATTER.format(date);
}

export function formatMinutesPercentage(value: number): string {
  return `${PERCENTAGE_FORMATTER.format(value)} %`;
}

export function formatMinutesCount(value: number): string {
  return COUNT_FORMATTER.format(value);
}
