import { Link } from '@tanstack/react-router';
import type { ImprovementActionSourceMinutesSummaryDto } from '@sigoa/shared';
import { StatusBadge } from '@/components/common/status-badge';
import { usePermission } from '@/hooks/use-permission';
import { formatMinutesNumberLabel } from '@/lib/document-labels';

export interface ImprovementActionMinutesSourceProps {
  /** Acta de origen; `null` si no se pudo recuperar. */
  readonly minutes: ImprovementActionSourceMinutesSummaryDto | null;
}

/** Resumen de solo lectura del acta desde la que se registró la acción de mejora (T-096-60, T-096-61). */
export function ImprovementActionMinutesSource({ minutes }: ImprovementActionMinutesSourceProps) {
  const { allowed: canViewMinutes } = usePermission('acta.ver');
  const isVoided = minutes?.status === 'VOIDED';
  const replacementLabel = minutes?.replacedByNumber
    ? `Reemplazada por el ${formatMinutesNumberLabel(minutes.replacedByNumber).replace(/^Acta /, 'acta ')}`
    : 'Aún no tiene un acta que la reemplace';

  return (
    <section
      aria-labelledby="improvement-minutes-source-title"
      className="space-y-2 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h2 id="improvement-minutes-source-title" className="text-h3 font-semibold">
        Acta de origen
      </h2>
      {minutes ? (
        <div className="space-y-1.5 text-small">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">
              {formatMinutesNumberLabel(minutes.number)}
            </span>
            <StatusBadge status={minutes.status} label={isVoided ? 'Anulada' : undefined} />
            {canViewMinutes && (
              <Link
                to="/sesiones/$sessionId/acta"
                params={{ sessionId: minutes.sessionId }}
                className="text-primary underline font-medium"
              >
                {isVoided ? 'Ver el acta vigente de la sesión' : 'Ver acta'}
              </Link>
            )}
            {isVoided && <span className="text-muted-foreground">{replacementLabel}</span>}
          </div>
          {isVoided && (
            <p className="text-muted-foreground">
              Esta acta está anulada; el origen se conserva como registro.
            </p>
          )}
        </div>
      ) : (
        <p className="text-small text-muted-foreground">
          No se pudo mostrar el acta de origen, pero la acción sigue vinculada a ella.
        </p>
      )}
    </section>
  );
}
