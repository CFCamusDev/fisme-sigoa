import type { SurveyParticipationResponse } from '@sigoa/shared';
import { AlertTriangle, CircleCheck, Clock, RefreshCw } from 'lucide-react';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useSurveyParticipation } from '../hooks/use-survey-participation';
import { getSurveyErrorMessage } from '../lib/survey-error-message';

const timeFormatter = new Intl.DateTimeFormat('es-PE', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Lima',
});

const numberFormatter = new Intl.NumberFormat('es-PE');

export interface ParticipationPanelProps {
  readonly surveyId: string;
  readonly refetchIntervalMs?: number;
  readonly status?: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
  readonly closeReason?: string | null;
}

interface CounterProps {
  readonly label: string;
  readonly value: number;
}

function Counter({ label, value }: CounterProps) {
  return (
    <div className="rounded-md border border-border bg-card p-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums text-card-foreground">
        {numberFormatter.format(value)}
      </dd>
    </div>
  );
}

function progressPercent(data: SurveyParticipationResponse): number {
  if (data.minRequired === 0) {
    return 100;
  }
  return Math.min(100, Math.round((data.answered / data.minRequired) * 100));
}

export function ParticipationPanel({
  surveyId,
  refetchIntervalMs,
  status,
  closeReason,
}: ParticipationPanelProps) {
  const query = useSurveyParticipation(surveyId, { refetchIntervalMs });

  if (query.isLoading) {
    return <LoadingState message="Cargando participación…" />;
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        title="No se pudo cargar la participación"
        message={getSurveyErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const data = query.data;
  const percent = progressPercent(data);
  const isEmpty = data.invited === 0 && data.answered === 0;

  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold">Avance de participación</h3>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted-foreground">
            Actualizado a las {timeFormatter.format(new Date(data.generatedAt))}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw
              className={cn('mr-1.5 h-4 w-4', query.isFetching && 'animate-spin')}
              aria-hidden="true"
            />
            {query.isFetching ? 'Actualizando…' : 'Actualizar'}
          </Button>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Counter label="Invitados" value={data.invited} />
        <Counter label="Respondidos" value={data.answered} />
        <Counter label="Pendientes" value={data.pending} />
        <Counter label="Vencidos" value={data.expired} />
      </dl>

      <p className="text-xs text-muted-foreground">
        Pendientes y vencidos cuentan únicamente a los invitados que aún no respondieron.
      </p>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium">
            Mínimo requerido: {numberFormatter.format(data.minRequired)}{' '}
            {data.minRequired === 1 ? 'respuesta' : 'respuestas'}
          </span>
          {data.minimumReached ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-2.5 py-0.5 font-medium text-success">
              <CircleCheck className="h-4 w-4" aria-hidden="true" />
              Mínimo alcanzado
            </span>
          ) : status !== 'CLOSED' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-info-border bg-info-soft px-2.5 py-0.5 font-medium text-info">
              <Clock className="h-4 w-4" aria-hidden="true" />
              Faltan {numberFormatter.format(data.remainingToMinimum)}{' '}
              {data.remainingToMinimum === 1 ? 'respuesta' : 'respuestas'} para el mínimo
            </span>
          ) : null}
        </div>
        <div
          role="progressbar"
          aria-label="Avance hacia el mínimo de respuestas"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${data.answered} de ${data.minRequired} respuestas mínimas`}
          className="h-3 w-full overflow-hidden rounded-full bg-brand-100"
        >
          <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
        </div>
        <p className="text-sm text-muted-foreground">
          {data.answered} de {data.minRequired} respuestas mínimas
        </p>
      </div>

      {isEmpty && (
        <p className="text-sm text-muted-foreground">Aún no hay invitaciones ni respuestas.</p>
      )}

      {status === 'CLOSED' && !data.minimumReached && (
        <Alert variant="warning">
          <AlertTriangle aria-hidden="true" />
          <AlertDescription>
            Cierre anticipado: {numberFormatter.format(data.answered)} de{' '}
            {numberFormatter.format(data.minRequired)} respuestas mínimas.
            {closeReason?.trim() ? ` Motivo: ${closeReason.trim()}` : ''}
          </AlertDescription>
        </Alert>
      )}

      <p aria-live="polite" className="sr-only">
        Respondidos: {data.answered}
      </p>
    </div>
  );
}
