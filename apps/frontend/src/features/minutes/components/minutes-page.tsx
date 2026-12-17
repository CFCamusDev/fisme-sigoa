import { useEffect, useRef } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { Can } from '@/components/common/can';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { useMinutesById } from '../hooks/use-minutes-by-id';
import { useSessionMinutes } from '../hooks/use-session-minutes';
import { getMinutesErrorMessage } from '../lib/minutes-error-message';
import { GenerateMinutesButton } from './generate-minutes-button';
import { MinutesDownloadActions } from './minutes-download-actions';
import { MinutesView } from './minutes-view';

export interface MinutesPageProps {
  readonly sessionId: string;
  /** Acta concreta de la sesión (p. ej. una original Anulada); sin él, el acta vigente (HU-046). */
  readonly minutesId?: string;
}

/** Página del acta de una sesión: estado vacío con «Generar acta» o la vista del acta (HU-042). */
export function MinutesPage({ sessionId, minutesId }: MinutesPageProps) {
  const navigate = useNavigate();
  const current = useSessionMinutes(minutesId ? undefined : sessionId);
  const specific = useMinutesById(minutesId);
  const query = minutesId ? specific : current;
  const { isLoading, isError, refetch } = query;
  const belongsElsewhere = Boolean(
    minutesId && specific.data && specific.data.sessionId !== sessionId,
  );
  const minutes = belongsElsewhere ? null : query.data;
  const error = belongsElsewhere
    ? { status: 404, message: 'El acta no pertenece a esta sesión.' }
    : query.error;
  const headingRef = useRef<HTMLSpanElement>(null);

  const handleCorrected = () => {
    headingRef.current?.focus();
    if (minutesId) {
      void navigate({ to: '/sesiones/$sessionId/acta', params: { sessionId } });
    }
  };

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
      <div className="space-y-2">
        <Link
          to="/sesiones"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Volver a sesiones</span>
        </Link>
        <PageHeader
          title={
            <span id="minutes-heading" ref={headingRef} tabIndex={-1} className="outline-none">
              Acta de la sesión
            </span>
          }
          description={
            minutes
              ? `Acta N.° ${minutes.number}`
              : 'Genera el acta con los resultados de las encuestas cerradas.'
          }
          actions={
            minutes ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <MinutesDownloadActions
                  minutesId={minutes.id}
                  minutesNumber={minutes.number}
                  status={minutes.status}
                  templateVersionNumber={minutes.templateVersion.number}
                />
                <StatusBadge status={minutes.status} />
              </div>
            ) : undefined
          }
        />
      </div>

      {isLoading ? (
        <LoadingState message="Cargando el acta de la sesión…" />
      ) : isError || belongsElsewhere ? (
        <ErrorState
          title="No se pudo cargar el acta"
          message={getMinutesErrorMessage(error)}
          onRetry={() => void refetch()}
        />
      ) : minutes ? (
        <MinutesView minutes={minutes} onCorrected={handleCorrected} />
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
