import { useEffect, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { Can } from '@/components/common/can';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { StatusBadge } from '@/components/common/status-badge';
import { useSessionMinutes } from '../hooks/use-session-minutes';
import { getMinutesErrorMessage } from '../lib/minutes-error-message';
import { GenerateMinutesButton } from './generate-minutes-button';
import { MinutesView } from './minutes-view';

export interface MinutesPageProps {
  readonly sessionId: string;
}

/** Página del acta de una sesión: estado vacío con «Generar acta» o la vista del acta (HU-042). */
export function MinutesPage({ sessionId }: MinutesPageProps) {
  const { data: minutes, isLoading, isError, error, refetch } = useSessionMinutes(sessionId);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!isLoading) {
      headingRef.current?.focus();
    }
  }, [isLoading]);

  return (
    <section
      aria-labelledby="minutes-heading"
      className="bg-background text-foreground space-y-6 p-6"
      data-session-id={sessionId}
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/sesiones"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Volver a sesiones</span>
          </Link>
          <h1
            id="minutes-heading"
            ref={headingRef}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight outline-none"
          >
            Acta de la sesión
          </h1>
          <p className="text-muted-foreground text-sm">
            {minutes
              ? `Acta N.° ${minutes.number}`
              : 'Genera el acta con los resultados de las encuestas cerradas.'}
          </p>
        </div>
        {minutes && <StatusBadge status={minutes.status} />}
      </header>

      {isLoading ? (
        <LoadingState message="Cargando el acta de la sesión…" />
      ) : isError ? (
        <ErrorState
          title="No se pudo cargar el acta"
          message={getMinutesErrorMessage(error)}
          onRetry={() => void refetch()}
        />
      ) : minutes ? (
        <MinutesView minutes={minutes} />
      ) : (
        <EmptyState
          title="Esta sesión todavía no tiene acta"
          description="El acta se genera en Borrador cuando todas las encuestas de la sesión están cerradas."
          action={
            <Can
              permission="acta.editar"
              scope="GLOBAL"
              fallback={
                <p className="text-muted-foreground text-sm">
                  No tienes permiso para generar actas.
                </p>
              }
            >
              <GenerateMinutesButton sessionId={sessionId} />
            </Can>
          }
        />
      )}
    </section>
  );
}
