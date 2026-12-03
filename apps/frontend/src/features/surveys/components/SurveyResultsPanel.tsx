import { CircleCheck, Clock, Info, RefreshCw } from 'lucide-react';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useSurveyResults } from '../hooks/use-survey-results';
import { getSurveyErrorMessage } from '../lib/survey-error-message';
import { formatCount } from '../lib/survey-results-format';
import { SurveyItemChart } from './SurveyItemChart';

export interface SurveyResultsPanelProps {
  readonly surveyId: string;
}

export function SurveyResultsPanel({ surveyId }: SurveyResultsPanelProps) {
  const query = useSurveyResults(surveyId);

  if (query.isLoading) {
    return <LoadingState message="Cargando resultados…" />;
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        title="No se pudieron cargar los resultados"
        message={getSurveyErrorMessage(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const data = query.data;
  const sections = [...new Set(data.items.map((item) => item.sectionTitle))];

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold">Resultados de la encuesta</h3>
          {!data.isFinal && (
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
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-medium">
            {formatCount(data.totalRespondents)}{' '}
            {data.totalRespondents === 1 ? 'respondiente' : 'respondientes'}
          </span>
          {data.minimumReached ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-success-border bg-success-soft px-2.5 py-0.5 font-medium text-success">
              <CircleCheck className="h-4 w-4" aria-hidden="true" />
              Mínimo alcanzado ({formatCount(data.minRequired)})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-info-border bg-info-soft px-2.5 py-0.5 font-medium text-info">
              <Clock className="h-4 w-4" aria-hidden="true" />
              Por debajo del mínimo ({formatCount(data.minRequired)})
            </span>
          )}
        </div>

        {data.isFinal ? (
          <p className="text-sm text-muted-foreground">
            Resultado definitivo calculado al cerrar la encuesta.
          </p>
        ) : (
          <p className="inline-flex items-center gap-1.5 text-sm text-info">
            <Info className="h-4 w-4" aria-hidden="true" />
            Resultado parcial: los porcentajes cambiarán mientras lleguen respuestas.
          </p>
        )}
      </div>

      {data.items.length === 0 ? (
        <EmptyState
          title="Esta encuesta no tiene ítems de OE o AG"
          description="No hay preguntas cerradas para calcular porcentajes."
        />
      ) : (
        sections.map((sectionTitle) => (
          <section key={sectionTitle} aria-label={sectionTitle} className="space-y-3">
            <h3 className="text-sm font-semibold text-muted-foreground">{sectionTitle}</h3>
            {data.items
              .filter((item) => item.sectionTitle === sectionTitle)
              .map((item) => (
                <SurveyItemChart key={item.questionId} item={item} />
              ))}
          </section>
        ))
      )}

      <section
        aria-label="Respuestas abiertas"
        className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
      >
        <h3 className="text-base font-semibold">Respuestas abiertas</h3>
        {data.openAnswers.every((group) => group.answers.length === 0) ? (
          <p className="text-sm text-muted-foreground">Sin respuestas abiertas.</p>
        ) : (
          data.openAnswers.map((group) => (
            <div key={group.questionId} className="space-y-1.5">
              <h4 className="text-sm font-semibold">{group.questionText}</h4>
              {group.answers.length === 0 ? (
                <p className="text-sm text-muted-foreground">Sin respuestas.</p>
              ) : (
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {group.answers.map((answer, index) => (
                    <li key={`${group.questionId}-${index}`}>{answer}</li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
