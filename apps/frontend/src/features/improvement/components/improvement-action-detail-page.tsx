import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, CircleAlert } from 'lucide-react';
import type { ActionFollowUpDto, ActionReportDto, ActionImpactEvaluationDto } from '@sigoa/shared';
import { Can } from '@/components/common/can';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-error';
import { formatDate } from '@/lib/date';
import { useAdvanceImprovementAction, useImprovementAction } from '../hooks';
import { ActionFollowUpForm } from './action-follow-up-form';
import { ActionImpactForm } from './action-impact-form';
import { ActionReportForm } from './action-report-form';
import { ImprovementActionMinutesSource } from './improvement-action-minutes-source';
import { ImprovementActionSourceSummary } from './improvement-action-source-summary';

export interface ImprovementActionDetailPageProps {
  readonly actionId: string;
}

const STATUS_LABELS = { APPROVED: 'Aprobada' } as const;

function FollowUpItem({ followUp }: { readonly followUp: ActionFollowUpDto }) {
  return (
    <li className="space-y-2 rounded-md border border-border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-foreground">
          {formatDate(followUp.createdAt)}
        </span>
        <span className="text-sm text-foreground">Avance: {followUp.progressPercent} %</span>
      </div>
      <div
        role="progressbar"
        aria-label="Avance del seguimiento"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={followUp.progressPercent}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full bg-primary" style={{ width: `${followUp.progressPercent}%` }} />
      </div>
      <p className="whitespace-pre-line text-sm text-foreground">{followUp.comment}</p>
      <ul className="space-y-1 text-sm">
        {followUp.evidences.map((evidence) => (
          <li key={`${evidence.url}-${evidence.description}`}>
            <a
              href={evidence.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline"
            >
              {evidence.description}
            </a>
          </li>
        ))}
      </ul>
    </li>
  );
}

function ReportCard({ report }: { readonly report: ActionReportDto }) {
  return (
    <section
      aria-label="Informe de la acción"
      className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6"
    >
      <h2 className="text-base font-semibold text-foreground">Informe de la acción</h2>
      <p className="text-xs text-muted-foreground">Registrado el {formatDate(report.createdAt)}</p>
      <dl className="space-y-3 text-sm">
        <div>
          <dt className="font-semibold text-foreground">Resumen</dt>
          <dd className="whitespace-pre-line text-foreground">{report.summary}</dd>
        </div>
        <div>
          <dt className="font-semibold text-foreground">Resultados</dt>
          <dd className="whitespace-pre-line text-foreground">{report.results}</dd>
        </div>
      </dl>
      <ul className="space-y-1 text-sm">
        {report.evidences.map((evidence) => (
          <li key={`${evidence.url}-${evidence.description}`}>
            <a
              href={evidence.url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline"
            >
              {evidence.description}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ImpactEvaluationCard({ evaluation }: { readonly evaluation: ActionImpactEvaluationDto }) {
  return (
    <section
      aria-label="Evaluación del impacto"
      className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6"
    >
      <h2 className="text-base font-semibold text-foreground">Evaluación del impacto</h2>
      <p className="text-xs text-muted-foreground">
        Registrada el {formatDate(evaluation.createdAt)}
      </p>
      <p className="whitespace-pre-line text-sm text-foreground">{evaluation.assessment}</p>
    </section>
  );
}

/** Ficha de una acción de mejora: datos, inicio de ejecución, historial de seguimiento (HU-066), informe y evaluación del impacto (HU-067). */
export function ImprovementActionDetailPage({ actionId }: ImprovementActionDetailPageProps) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const [advanceError, setAdvanceError] = useState<string | null>(null);
  const actionQuery = useImprovementAction(actionId);
  const advanceMutation = useAdvanceImprovementAction(actionId);
  const action = actionQuery.data;

  async function handleAdvance() {
    setAdvanceError(null);
    setFeedback(null);
    try {
      await advanceMutation.mutateAsync();
      setFeedback('La acción pasó a En ejecución.');
    } catch (error) {
      setAdvanceError(
        error instanceof ApiError ? error.message : 'No se pudo iniciar la ejecución de la acción.',
      );
    }
  }

  const loadError =
    actionQuery.error instanceof ApiError && actionQuery.error.status === 403
      ? 'No tienes permiso para ver esta acción de mejora.'
      : actionQuery.error instanceof ApiError && actionQuery.error.status === 404
        ? 'No se encontró la acción de mejora.'
        : 'No se pudo cargar la acción de mejora.';

  return (
    <div className="space-y-6 bg-background text-foreground">
      <div>
        <Link
          to={action?.planId ? '/planes-mejora/$planId' : '/planes-mejora'}
          params={action?.planId ? { planId: action.planId } : {}}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {action?.planId ? 'Volver al plan de mejora' : 'Volver a planes de mejora'}
        </Link>
      </div>

      {actionQuery.isLoading && (
        <p className="text-sm text-muted-foreground">Cargando acción de mejora…</p>
      )}

      {actionQuery.isError && (
        <Alert variant="danger">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {action && (
        <>
          <PageHeader
            title={`Acción ${action.code}`}
            description={action.name}
            actions={
              <StatusBadge
                status={action.status}
                label={action.status === 'APPROVED' ? STATUS_LABELS.APPROVED : undefined}
              />
            }
          />

          {feedback && (
            <Alert>
              <AlertDescription>{feedback}</AlertDescription>
            </Alert>
          )}

          {action.source.attributeResult && (
            <ImprovementActionSourceSummary
              item={action.source.attributeResult}
              semester={action.source.attributeResult.semesterCode}
            />
          )}

          {action.source.type === 'MINUTES' && (
            <ImprovementActionMinutesSource minutes={action.source.minutes} />
          )}

          <section
            aria-label="Datos de la acción"
            className="rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6"
          >
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div className="sm:col-span-2">
                <dt className="font-semibold text-foreground">Descripción</dt>
                <dd className="whitespace-pre-line text-foreground">{action.description}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Responsable</dt>
                <dd className="text-foreground">
                  {action.responsible.degree
                    ? `${action.responsible.degree} ${action.responsible.fullName}`
                    : action.responsible.fullName}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Plazo</dt>
                <dd className="text-foreground">{formatDate(action.deadline)}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Inicio de la ejecución</dt>
                <dd className="text-foreground">
                  {action.startedAt ? formatDate(action.startedAt) : 'Aún no iniciada'}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Objetivos educacionales</dt>
                <dd className="text-foreground">
                  {action.objectives.length > 0 ? (
                    <ul className="space-y-1">
                      {action.objectives.map((objective) => (
                        <li key={objective.id}>
                          {objective.code} · {objective.statement}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Atributos del graduado</dt>
                <dd className="text-foreground">
                  {action.attributes.length > 0 ? (
                    <ul className="space-y-1">
                      {action.attributes.map((attribute) => (
                        <li key={attribute.id}>
                          {attribute.code} · {attribute.name}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Recursos</dt>
                <dd className="whitespace-pre-line text-foreground">{action.resources}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Metas</dt>
                <dd className="whitespace-pre-line text-foreground">{action.goals}</dd>
              </div>
            </dl>
          </section>

          {action.status === 'APPROVED' && (
            <Can permission="accion_mejora.avanzar" scope="OWN">
              <section className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6">
                <h2 className="text-base font-semibold text-foreground">Iniciar ejecución</h2>
                <p className="text-sm text-muted-foreground">
                  Al iniciar, la acción pasa a En ejecución y se registra la fecha de inicio.
                </p>
                {advanceError && (
                  <Alert variant="danger">
                    <CircleAlert aria-hidden="true" />
                    <AlertDescription>{advanceError}</AlertDescription>
                  </Alert>
                )}
                <Button
                  type="button"
                  onClick={() => void handleAdvance()}
                  disabled={advanceMutation.isPending}
                >
                  {advanceMutation.isPending ? 'Iniciando…' : 'Iniciar ejecución'}
                </Button>
              </section>
            </Can>
          )}

          {action.status === 'IN_PROGRESS' && (
            <Can permission="accion_mejora.avanzar" scope="OWN">
              <ActionFollowUpForm
                actionId={action.id}
                onRegistered={() => {
                  setFeedback('Seguimiento registrado.');
                }}
              />
            </Can>
          )}

          {action.status === 'IN_PROGRESS' && (
            <Can permission="accion_mejora.avanzar" scope="OWN">
              <ActionReportForm
                actionId={action.id}
                onRegistered={() => {
                  setFeedback('Informe registrado: la acción pasó a Implementada.');
                }}
              />
            </Can>
          )}

          {action.status === 'IMPLEMENTED' && (
            <Can permission="accion_mejora.avanzar" scope="GLOBAL">
              <ActionImpactForm
                actionId={action.id}
                onEvaluated={() => {
                  setFeedback('Evaluación registrada: la acción pasó a Evaluada.');
                }}
              />
            </Can>
          )}

          {action.report && <ReportCard report={action.report} />}
          {action.impactEvaluation && <ImpactEvaluationCard evaluation={action.impactEvaluation} />}

          <section
            aria-label="Historial de seguimiento"
            className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6"
          >
            <h2 className="text-base font-semibold text-foreground">
              Historial de seguimiento ({action.followUps.length})
            </h2>
            {action.followUps.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no hay seguimientos registrados.</p>
            ) : (
              <ol className="space-y-3">
                {action.followUps.map((followUp) => (
                  <FollowUpItem key={followUp.id} followUp={followUp} />
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
  );
}
