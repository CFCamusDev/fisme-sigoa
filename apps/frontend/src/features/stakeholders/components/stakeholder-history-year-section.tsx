import type { ReactNode } from 'react';
import type { StakeholderHistoryYear } from '@sigoa/shared';
import { StatusBadge } from '@/components/common/status-badge';
import { formatDate, formatDateTime } from '@/lib/date';
import { formatMinutesNumberLabel } from '@/lib/document-labels';
import {
  HISTORY_RESPONSE_CHANNEL_LABELS,
  HISTORY_SESSION_MODALITY_LABELS,
} from '../lib/stakeholder-history-labels';
import { STAKEHOLDER_LIST_TYPE_LABELS } from '../lib/stakeholder-list-labels';

export interface StakeholderHistoryYearSectionProps {
  readonly group: StakeholderHistoryYear;
}

interface HistoryBlockProps {
  readonly title: string;
  readonly emptyText: string;
  readonly count: number;
  readonly children: ReactNode;
}

function HistoryBlock({ title, emptyText, count, children }: HistoryBlockProps) {
  return (
    <div className="space-y-2">
      <h3 className="text-h3 font-semibold text-foreground">{title}</h3>
      {count === 0 ? (
        <p className="text-body text-muted-foreground">{emptyText}</p>
      ) : (
        <ul className="space-y-2 text-body text-card-foreground">{children}</ul>
      )}
    </div>
  );
}

/** Participación del constituyente en un año: listas, sesiones, encuestas y actas (HU-024, CA1). */
export function StakeholderHistoryYearSection({ group }: StakeholderHistoryYearSectionProps) {
  const headingId = `stakeholder-history-year-${group.year}`;

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h2 id={headingId} className="text-h2 font-bold text-foreground">
        {group.year}
      </h2>

      <HistoryBlock title="Listas" emptyText="Sin listas en este año." count={group.lists.length}>
        {group.lists.map((item) => (
          <li key={item.listId}>
            <span className="font-medium text-foreground">
              {STAKEHOLDER_LIST_TYPE_LABELS[item.type]}
            </span>
            {item.studyPlanNumber ? ` · Plan de estudios ${item.studyPlanNumber}` : ''}
            {item.version ? ` · Versión ${item.version}` : ''}
            {item.position ? ` · ${item.position}` : ''}
          </li>
        ))}
      </HistoryBlock>

      <HistoryBlock
        title="Sesiones"
        emptyText="Sin sesiones con asistencia en este año."
        count={group.sessions.length}
      >
        {group.sessions.map((item) => (
          <li key={item.sessionId}>
            <span className="font-medium text-foreground">
              {formatDate(item.sessionDate)} · {item.startTime}
            </span>
            {` · ${HISTORY_SESSION_MODALITY_LABELS[item.modality]}`}
            {` · ${STAKEHOLDER_LIST_TYPE_LABELS[item.stakeholderType]}`}
            {item.position ? ` · ${item.position}` : ''}
          </li>
        ))}
      </HistoryBlock>

      <HistoryBlock
        title="Encuestas respondidas"
        emptyText="Sin encuestas respondidas en este año."
        count={group.surveys.length}
      >
        {group.surveys.map((item) => (
          <li key={item.surveyId}>
            <span className="font-medium text-foreground">{item.title}</span>
            {` · Respondida el ${formatDateTime(item.submittedAt)} ${HISTORY_RESPONSE_CHANNEL_LABELS[item.channel]}`}
          </li>
        ))}
      </HistoryBlock>

      <HistoryBlock title="Actas" emptyText="Sin actas en este año." count={group.minutes.length}>
        {group.minutes.map((item) => (
          <li key={item.minutesId} className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">
              {formatMinutesNumberLabel(item.number)}
            </span>
            <StatusBadge status={item.status} />
            <span>Sesión del {formatDate(item.sessionDate)}</span>
          </li>
        ))}
      </HistoryBlock>
    </section>
  );
}
