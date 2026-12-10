import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, CircleAlert } from 'lucide-react';
import type { ActionFollowUpDto } from '@sigoa/shared';
import { Can } from '@/components/common/can';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-error';
import { formatDate } from '@/lib/date';
import { useAdvanceImprovementAction, useImprovementAction } from '../hooks';
import { ActionFollowUpForm } from './action-follow-up-form';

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

/** Ficha de una acción de mejora: datos, inicio de ejecución e historial de seguimiento (HU-066). */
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
