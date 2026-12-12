import type { ProcessExecutionStatusValue, SessionDto, SessionListItemDto } from '@sigoa/shared';
import type { StatusKey } from '@/lib/status';
import { Can } from '@/components/common/can';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { STAKEHOLDER_LIST_TYPE_LABELS } from '@/features/stakeholders';
import { tourAnchor } from '@/features/onboarding';
import { usePermission } from '@/hooks/use-permission';
import {
  MINUTES_STATUS_LABELS,
  SESSION_MODALITY_LABELS,
  SURVEY_STATUS_LABELS,
  formatSessionDate,
} from '../lib/session-labels';
import { sessionRowActionLabel } from '../lib/session-row-actions';

const ATTENDEE_COUNT_FORMAT = new Intl.NumberFormat('es-PE');

interface DocumentStatusCellProps {
  /** Estado a mostrar; `null` = el documento no existe todavía. */
  readonly status: StatusKey | null;
  readonly label: string;
  readonly emptyLabel: string;
  /** Nombre accesible del enlace: describe a dónde lleva. */
  readonly linkLabel: string;
  readonly onOpen?: () => void;
}

/** Estado de la encuesta o el acta de una sesión, con enlace a su pantalla si el permiso lo permite. */
function DocumentStatusCell({
  status,
  label,
  emptyLabel,
  linkLabel,
  onOpen,
}: DocumentStatusCellProps) {
  const content = status ? (
    <StatusBadge status={status} label={label} />
  ) : (
    <span className="text-muted-foreground">{emptyLabel}</span>
  );
  if (!onOpen) {
    return content;
  }
  return (
    <button
      type="button"
      aria-label={linkLabel}
      onClick={onOpen}
      className="rounded-md underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {content}
    </button>
  );
}

export interface SessionsTableProps {
  readonly items: readonly SessionListItemDto[];
  readonly executionNamesById: ReadonlyMap<string, string>;
  readonly executionStatusesById?: ReadonlyMap<string, ProcessExecutionStatusValue>;
  readonly onEdit: (session: SessionDto) => void;
  readonly onManageAttendees?: (session: SessionDto) => void;
  readonly onOpenSurveys?: (session: SessionDto) => void;
  readonly onOpenMinutes?: (session: SessionDto) => void;
  readonly onOpenConvocation?: (session: SessionDto) => void;
  readonly onOpenEvidences?: (session: SessionDto) => void;
}

export function SessionsTable({
  items,
  executionNamesById,
  executionStatusesById,
  onEdit,
  onManageAttendees,
  onOpenSurveys,
  onOpenMinutes,
  onOpenConvocation,
  onOpenEvidences,
}: SessionsTableProps) {
  const { allowed: canEditSession } = usePermission('sesion.editar', 'GLOBAL');
  const { allowed: canViewSurveys } = usePermission('encuesta.ver', 'GLOBAL');
  const { allowed: canViewMinutes } = usePermission('acta.ver', 'GLOBAL');
  const { allowed: canViewSession } = usePermission('sesion.ver', 'GLOBAL');
  const showActionsColumn =
    canEditSession ||
    (canViewSession &&
      (Boolean(onManageAttendees) || Boolean(onOpenConvocation) || Boolean(onOpenEvidences))) ||
    (Boolean(onOpenSurveys) && canViewSurveys) ||
    (Boolean(onOpenMinutes) && canViewMinutes);
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card text-card-foreground">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="border-b border-border bg-muted text-foreground">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">
              Fecha
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Hora
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Constituyente
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Modalidad
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Enlaces
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Asistentes
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Encuesta
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Acta
            </th>
            <th scope="col" className="px-4 py-3 font-medium">
              Ejecuciones
            </th>
            {showActionsColumn && (
              <th scope="col" className="px-4 py-3 text-right font-medium">
                Acciones
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((session, rowIndex) => {
            const allExecutionsClosedOrVoided =
              session.executionIds.length > 0 &&
              session.executionIds.every((execId) => {
                const status = executionStatusesById?.get(execId);
                return status === 'CLOSED' || status === 'VOIDED';
              });
            const lockedReasonId = `session-locked-${session.id}`;

            return (
              <tr key={session.id} className="hover:bg-muted/40">
                <td className="px-4 py-3 whitespace-nowrap">
                  {formatSessionDate(session.sessionDate)}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">{session.startTime}</td>
                <td className="px-4 py-3">
                  {STAKEHOLDER_LIST_TYPE_LABELS[session.stakeholderType]}
                </td>
                <td className="px-4 py-3">{SESSION_MODALITY_LABELS[session.modality]}</td>
                <td className="px-4 py-3">
                  {!session.meetingUrl && !session.recordingUrl ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {session.meetingUrl && (
                        <a
                          href={session.meetingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary underline underline-offset-2"
                        >
                          Reunión
                        </a>
                      )}
                      {session.recordingUrl && (
                        <a
                          href={session.recordingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary underline underline-offset-2"
                        >
                          Grabación
                        </a>
                      )}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                  {ATTENDEE_COUNT_FORMAT.format(session.attendeeCount)}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <DocumentStatusCell
                    status={session.surveyStatus}
                    label={session.surveyStatus ? SURVEY_STATUS_LABELS[session.surveyStatus] : ''}
                    emptyLabel="Sin encuesta"
                    linkLabel={`Encuesta: ${session.surveyStatus ? SURVEY_STATUS_LABELS[session.surveyStatus] : 'Sin encuesta'}`}
                    onOpen={
                      onOpenSurveys && canViewSurveys ? () => onOpenSurveys(session) : undefined
                    }
                  />
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <DocumentStatusCell
                    status={session.minuteStatus}
                    label={session.minuteStatus ? MINUTES_STATUS_LABELS[session.minuteStatus] : ''}
                    emptyLabel="Sin acta"
                    linkLabel={`Acta: ${session.minuteStatus ? MINUTES_STATUS_LABELS[session.minuteStatus] : 'Sin acta'}`}
                    onOpen={
                      onOpenMinutes && canViewMinutes ? () => onOpenMinutes(session) : undefined
                    }
                  />
                </td>
                <td className="px-4 py-3">
                  <ul className="space-y-0.5">
                    {session.executionIds.map((execId) => (
                      <li key={execId}>{executionNamesById.get(execId) ?? execId}</li>
                    ))}
                  </ul>
                </td>
                {showActionsColumn && (
                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-col items-end gap-1">
                      <div className="flex justify-end gap-2">
                        {onOpenSurveys && (
                          <Can permission="encuesta.ver" scope="GLOBAL">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => onOpenSurveys(session)}
                              {...(rowIndex === 0 ? tourAnchor('sessions-survey-button') : {})}
                            >
                              {sessionRowActionLabel('survey')}
                            </Button>
                          </Can>
                        )}
                        {onOpenMinutes && (
                          <Can permission="acta.ver" scope="GLOBAL">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => onOpenMinutes(session)}
                              {...(rowIndex === 0 ? tourAnchor('sessions-minutes-button') : {})}
                            >
                              {sessionRowActionLabel('minutes')}
                            </Button>
                          </Can>
                        )}
                        <Can permission="sesion.ver" scope="GLOBAL">
                          {onManageAttendees && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={canEditSession && allExecutionsClosedOrVoided}
                              aria-describedby={
                                canEditSession && allExecutionsClosedOrVoided
                                  ? lockedReasonId
                                  : undefined
                              }
                              onClick={() => onManageAttendees(session)}
                            >
                              {sessionRowActionLabel('attendees')}
                            </Button>
                          )}
                          {onOpenConvocation && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => onOpenConvocation(session)}
                            >
                              {sessionRowActionLabel('convocation')}
                            </Button>
                          )}
                          {onOpenEvidences && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => onOpenEvidences(session)}
                            >
                              {sessionRowActionLabel('evidences')}
                            </Button>
                          )}
                        </Can>
                        <Can permission="sesion.editar" scope="GLOBAL">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={allExecutionsClosedOrVoided}
                            aria-describedby={
                              allExecutionsClosedOrVoided ? lockedReasonId : undefined
                            }
                            onClick={() => onEdit(session)}
                          >
                            {sessionRowActionLabel('edit')}
                          </Button>
                        </Can>
                      </div>
                      {allExecutionsClosedOrVoided && canEditSession && (
                        <p id={lockedReasonId} className="text-xs text-muted-foreground">
                          Sus ejecuciones están Cerradas o Anuladas
                        </p>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
