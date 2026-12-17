import type { MinutesDto } from '@sigoa/shared';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Pencil } from 'lucide-react';
import { Can } from '@/components/common/can';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  MINUTES_CONTRIBUTION_KIND_LABELS,
  MINUTES_MODALITY_LABELS,
  MINUTES_STATUSES_WITH_FROZEN_EVIDENCE,
  formatMinutesCount,
  formatMinutesDate,
  formatMinutesDateTime,
  formatMinutesPercentage,
} from '../lib/minutes-labels';
import { MinutesCorrectionNotice } from './minutes-correction-notice';
import { MinutesCorrectionPanel } from './minutes-correction-panel';
import { MinutesEditor } from './minutes-editor';
import { MinutesReviewActions } from './minutes-review-actions';
import { MinutesSignatureCard } from './minutes-signature-card';
import { MinutesSignPanel } from './minutes-sign-panel';

const SIZE_FORMATTER = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${SIZE_FORMATTER.format(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${SIZE_FORMATTER.format(bytes / 1024)} KB`;
  }
  return `${SIZE_FORMATTER.format(bytes / (1024 * 1024))} MB`;
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h2 id={headingId} className="text-base font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function LinkValue({ url }: { readonly url: string | null }) {
  if (!url) {
    return <span className="text-muted-foreground">No registrado</span>;
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline underline-offset-2"
    >
      {url}
    </a>
  );
}

export interface MinutesViewProps {
  readonly minutes: MinutesDto;
  /** Se invoca al crear la corrección de un acta Firmada (HU-046). */
  readonly onCorrected?: (correction: MinutesDto) => void;
}

/**
 * Vista del acta: general, agenda, asistentes, resultados y aportes (HU-042). Con el acta en Borrador y
 * el permiso `acta.editar` ofrece editar la agenda y los aportes (HU-043); los resultados, asistentes e
 * información general siempre son de solo lectura (CA2).
 */
export function MinutesView({ minutes, onCorrected }: MinutesViewProps) {
  const { content } = minutes;
  const { general } = content;
  const [editing, setEditing] = useState(false);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const closeEditor = useCallback(() => setEditing(false), []);

  useEffect(() => {
    if (wasEditing.current && !editing) {
      editButtonRef.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing]);

  return (
    <div className="space-y-4">
      <MinutesCorrectionNotice minutes={minutes} />

      <Section title="Plantilla usada">
        <p className="text-sm">
          {minutes.templateVersion.templateName} · versión {minutes.templateVersion.number}
        </p>
        <p className="text-muted-foreground text-sm">
          Generada el {formatMinutesDateTime(minutes.createdAt)}
        </p>
      </Section>

      {minutes.status === 'DRAFT' && minutes.returnComment && (
        <Alert className="border-border bg-muted text-muted-foreground">
          <AlertTitle className="text-foreground">Devuelta a Borrador</AlertTitle>
          <AlertDescription>{minutes.returnComment}</AlertDescription>
        </Alert>
      )}

      {minutes.status === 'DRAFT' ? (
        editing ? (
          <Can permission="acta.editar" scope="GLOBAL">
            <MinutesEditor minutes={minutes} onClose={closeEditor} />
          </Can>
        ) : (
          <div className="flex flex-wrap items-start gap-2">
            <Can permission="acta.editar" scope="GLOBAL">
              <Button ref={editButtonRef} type="button" onClick={() => setEditing(true)}>
                <Pencil className="size-4" aria-hidden="true" />
                <span>Editar acta</span>
              </Button>
            </Can>
            <MinutesReviewActions minutes={minutes} />
          </div>
        )
      ) : (
        <MinutesReviewActions minutes={minutes} />
      )}

      {minutes.status === 'IN_REVIEW' && (
        <Can permission="acta.firmar" scope="GLOBAL">
          <MinutesSignPanel minutes={minutes} />
        </Can>
      )}

      {minutes.status === 'SIGNED' && minutes.signature && (
        <MinutesSignatureCard signature={minutes.signature} />
      )}

      {minutes.status === 'SIGNED' && !minutes.replacedByMinutesId && (
        <Can permission="acta.anular" scope="GLOBAL">
          <MinutesCorrectionPanel minutes={minutes} onCorrected={onCorrected} />
        </Can>
      )}

      {minutes.status === 'IN_REVIEW' && minutes.reviewSnapshot && (
        <Section title="Firmantes congelados">
          <p className="text-muted-foreground text-sm">
            Congelado el {formatMinutesDateTime(minutes.reviewSnapshot.frozenAt)}
          </p>
          <ul className="space-y-1 text-sm">
            {minutes.reviewSnapshot.signers.map((signer, index) => (
              <li key={`${signer.fullName}-${index}`} className="flex items-center gap-2">
                <span className="font-medium">
                  {signer.degree ? `${signer.degree} ${signer.fullName}` : signer.fullName}
                </span>
                <span className="text-muted-foreground">
                  — {signer.position === 'PRESIDENT' ? 'Presidente' : 'Miembro'}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {MINUTES_STATUSES_WITH_FROZEN_EVIDENCE.includes(minutes.status) &&
        minutes.reviewSnapshot &&
        (minutes.reviewSnapshot.evidences.length > 0 ||
          minutes.reviewSnapshot.omittedEvidenceCount > 0) && (
          <Section title="Evidencias fotográficas">
            {minutes.reviewSnapshot.evidences.length > 0 && (
              <ul className="space-y-1 text-sm">
                {minutes.reviewSnapshot.evidences.map((evidence) => (
                  <li key={evidence.evidenceId} className="flex flex-wrap items-baseline gap-2">
                    <span className="font-medium text-foreground">{evidence.description}</span>
                    <span className="text-muted-foreground">
                      ({evidence.fileName}, {formatBytes(evidence.sizeBytes)})
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {minutes.reviewSnapshot.omittedEvidenceCount > 0 && (
              <p className="text-muted-foreground text-sm">
                {minutes.reviewSnapshot.omittedEvidenceCount} evidencia(s) no se incluyó(yeron) en
                el PDF por superar el límite de cantidad o de peso.
              </p>
            )}
          </Section>
        )}

      <Section title="Información general">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Fecha</dt>
            <dd>{formatMinutesDate(general.sessionDate)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Hora de inicio</dt>
            <dd>{general.startTime}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Modalidad</dt>
            <dd>{MINUTES_MODALITY_LABELS[general.modality]}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Convocada por</dt>
            <dd>{general.convenedBy}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Enlace de la reunión</dt>
            <dd className="break-all">
              <LinkValue url={general.meetingUrl} />
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Enlace de la grabación</dt>
            <dd className="break-all">
              <LinkValue url={general.recordingUrl} />
            </dd>
          </div>
        </dl>
      </Section>

      {!editing && (
        <Section title="Agenda">
          {content.agenda.length === 0 ? (
            <p className="text-muted-foreground text-sm">La agenda no tiene puntos.</p>
          ) : (
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {content.agenda.map((point) => (
                <li key={point.number}>{point.item}</li>
              ))}
            </ol>
          )}
        </Section>
      )}

      <Section title="Asistentes">
        {content.attendees.length === 0 ? (
          <p className="text-muted-foreground text-sm">No se registraron asistentes.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Asistentes de la sesión</caption>
              <thead className="bg-muted text-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    N.°
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Nombre
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Cargo
                  </th>
                </tr>
              </thead>
              <tbody>
                {content.attendees.map((attendee) => (
                  <tr key={attendee.number} className="border-t border-border">
                    <td className="px-3 py-2">{attendee.number}</td>
                    <td className="px-3 py-2">{attendee.name}</td>
                    <td className="px-3 py-2">{attendee.role ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Resultados de las encuestas">
        <p className="text-muted-foreground text-sm">
          Los resultados provienen de las encuestas cerradas y no se editan a mano.
        </p>
        {content.results.length === 0 ? (
          <p className="text-muted-foreground text-sm">No hay resultados registrados.</p>
        ) : (
          <div className="space-y-5">
            {content.results.map((survey) => (
              <div key={survey.surveyId} className="space-y-2">
                <h3 className="text-sm font-semibold">{survey.surveyTitle}</h3>
                <p className="text-muted-foreground text-sm">
                  Participantes: {formatMinutesCount(survey.totalRespondents)}
                </p>
                {survey.earlyClose && (
                  <Alert variant="warning">
                    <AlertTriangle aria-hidden="true" />
                    <AlertDescription>
                      Cierre anticipado: {formatMinutesCount(survey.totalRespondents)} de{' '}
                      {formatMinutesCount(survey.earlyClose.minRequired)} respuestas mínimas.
                      {survey.earlyClose.reason?.trim()
                        ? ` Motivo: ${survey.earlyClose.reason.trim()}`
                        : ''}
                    </AlertDescription>
                  </Alert>
                )}
                {survey.items.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <caption className="sr-only">Resultados de {survey.surveyTitle}</caption>
                      <thead className="bg-muted text-foreground">
                        <tr>
                          <th scope="col" className="px-3 py-2 font-medium">
                            Elemento
                          </th>
                          <th scope="col" className="px-3 py-2 font-medium">
                            Respuestas
                          </th>
                          <th scope="col" className="px-3 py-2 font-medium">
                            Distribución
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {survey.items.map((item) => (
                          <tr key={item.questionId} className="border-t border-border align-top">
                            <td className="px-3 py-2">
                              {item.code ? `${item.code} · ${item.statement}` : item.statement}
                            </td>
                            <td className="px-3 py-2">{formatMinutesCount(item.answered)}</td>
                            <td className="px-3 py-2">
                              {item.hasResponses
                                ? item.levels
                                    .map(
                                      (level) =>
                                        `${level.label}: ${formatMinutesPercentage(level.percentage)}`,
                                    )
                                    .join(' · ')
                                : 'Sin respuestas'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>

      {!editing && (
        <Section title="Aportes">
          {minutes.contributions.length === 0 ? (
            <p className="text-muted-foreground text-sm">El acta todavía no tiene aportes.</p>
          ) : (
            <ul className="space-y-3">
              {minutes.contributions.map((contribution) => (
                <li key={contribution.id} className="space-y-1 text-sm">
                  <p className="font-medium">
                    {contribution.heading}{' '}
                    <span className="text-muted-foreground font-normal">
                      ({MINUTES_CONTRIBUTION_KIND_LABELS[contribution.kind]})
                    </span>
                  </p>
                  <p className="whitespace-pre-line">{contribution.text}</p>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}
