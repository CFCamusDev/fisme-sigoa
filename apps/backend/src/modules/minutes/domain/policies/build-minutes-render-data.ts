import type { MinutesEvidenceAllowedMimeType } from '@sigoa/shared';
import type { Minutes } from '../entities/minutes.js';
import type { MinutesContribution } from '../entities/minutes-contribution.js';
import type { MinutesSessionModality } from './minutes-content.js';

export interface MinutesRenderEvidenceItem {
  readonly caption: string;
  readonly mimeType: MinutesEvidenceAllowedMimeType;
  readonly content: Buffer;
}

export interface MinutesRenderEvidenceInput {
  readonly items: readonly MinutesRenderEvidenceItem[];
  readonly omittedCount: number;
  readonly isDraftPreview: boolean;
}

const TRANSPARENT_PIXEL_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

export interface MinutesRenderData {
  readonly scalars: Readonly<Record<string, string>>;
  readonly collections: Readonly<Record<string, readonly Readonly<Record<string, string>>[]>>;
}

const MODALITY_LABELS: Readonly<Record<MinutesSessionModality, string>> = {
  VIRTUAL: 'Virtual',
  IN_PERSON: 'Presencial',
  HYBRID: 'Híbrida',
};

const DATE_FORMATTER = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
});

const PERCENT_FORMATTER = new Intl.NumberFormat('es-PE', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const INTEGER_FORMATTER = new Intl.NumberFormat('es-PE', {
  maximumFractionDigits: 0,
});

function formatSessionDateTime(sessionDate: string, startTime: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sessionDate);
  if (!match) {
    return `${sessionDate} ${startTime}`.trim();
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return `${DATE_FORMATTER.format(utcDate)} ${startTime}`.trim();
}

function formatSignerRole(position: 'PRESIDENT' | 'MEMBER'): string {
  return position === 'PRESIDENT'
    ? 'Presidente del Comité de Calidad'
    : 'Miembro del Comité de Calidad';
}

function formatContributionText(contribution: MinutesContribution): string {
  const text = contribution.text.trim();
  if (contribution.kind === 'OPEN_QUESTION') {
    return text.length > 0 ? `${contribution.heading}: ${text}` : `${contribution.heading}: —`;
  }
  return text.length > 0 ? text : '—';
}

/**
 * Construye los datos de renderizado del acta (Anexo 2) para la plantilla oficial `ACTA` (RF-047).
 * Función pura sin acceso a red, base de datos ni datos personales sensibles (DNI o correo).
 */
export function buildMinutesRenderData(
  minutes: Minutes,
  contributions: readonly MinutesContribution[],
  evidences: MinutesRenderEvidenceInput,
): MinutesRenderData {
  const { general, agenda, attendees, results } = minutes.content;

  const scalars: Record<string, string> = {
    'minutes.number': minutes.number,
    'minutes.convenedBy': general.convenedBy.trim().length > 0 ? general.convenedBy : '—',
    'minutes.dateTime': formatSessionDateTime(general.sessionDate, general.startTime),
    'minutes.modality': MODALITY_LABELS[general.modality],
    'minutes.meetingUrl': general.meetingUrl ?? '—',
    'minutes.recordingUrl': general.recordingUrl ?? '—',
  };

  const agendaRows = agenda.map((point) => ({
    number: String(point.number),
    item: point.item,
  }));

  const attendeeRows = attendees.map((attendee) => ({
    number: String(attendee.number),
    name: attendee.name,
    role: attendee.role ?? '—',
  }));

  const resultRows = results.flatMap((survey) => {
    const rows = survey.items.map((item) => ({
      code: item.code ?? '—',
      statement: item.statement,
      levels:
        item.levels.length > 0
          ? item.levels
              .map((lvl) => `${lvl.label}: ${PERCENT_FORMATTER.format(lvl.percentage)} %`)
              .join(' · ')
          : '—',
      total: INTEGER_FORMATTER.format(item.answered),
    }));

    if (survey.earlyClose) {
      const reasonText = survey.earlyClose.reason?.trim()
        ? survey.earlyClose.reason.trim()
        : 'Sin motivo registrado';
      rows.push({
        code: '—',
        statement: `Cierre anticipado: ${INTEGER_FORMATTER.format(survey.totalRespondents)} de ${INTEGER_FORMATTER.format(survey.earlyClose.minRequired)} respuestas mínimas. Motivo: ${reasonText}`,
        levels: '—',
        total: INTEGER_FORMATTER.format(survey.totalRespondents),
      });
    }

    return rows;
  });

  const contributionRows = [...contributions]
    .sort((a, b) => a.order - b.order)
    .map((contribution) => ({
      code: contribution.code ?? '—',
      text: formatContributionText(contribution),
    }));

  const signerRows = (minutes.reviewSnapshot?.signers ?? []).map((signer) => ({
    name: signer.degree ? `${signer.degree} ${signer.fullName}` : signer.fullName,
    role: formatSignerRole(signer.position),
  }));

  const evidenceRows: Array<{ caption: string; url: string }> = [];
  if (evidences.isDraftPreview && (evidences.items.length > 0 || evidences.omittedCount > 0)) {
    evidenceRows.push({
      caption: 'Vista previa: el acta está en Borrador y las evidencias pueden cambiar.',
      url: TRANSPARENT_PIXEL_DATA_URI,
    });
  }
  for (const item of evidences.items) {
    evidenceRows.push({
      caption: item.caption.trim().length > 0 ? item.caption : '—',
      url: `data:${item.mimeType};base64,${item.content.toString('base64')}`,
    });
  }
  if (evidences.omittedCount > 0) {
    evidenceRows.push({
      caption: `${evidences.omittedCount} evidencia(s) no se incluyó(yeron) por superar el límite de cantidad o de peso.`,
      url: TRANSPARENT_PIXEL_DATA_URI,
    });
  }

  return {
    scalars,
    collections: {
      agenda: agendaRows,
      attendees: attendeeRows,
      results: resultRows,
      contributions: contributionRows,
      evidence: evidenceRows,
      signers: signerRows,
    },
  };
}
