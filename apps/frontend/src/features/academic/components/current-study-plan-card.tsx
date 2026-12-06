import type { StudyPlanDto } from '@sigoa/shared';
import { StatusBadge } from '@/components/common/status-badge';
import { formatDate } from '@/lib/date';

export interface CurrentStudyPlanCardProps {
  readonly plan: StudyPlanDto | null;
}

export function CurrentStudyPlanCard({ plan }: CurrentStudyPlanCardProps) {
  return (
    <section
      aria-labelledby="current-study-plan-heading"
      className="rounded-lg border border-border bg-card p-6 text-card-foreground"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 id="current-study-plan-heading" className="text-lg font-semibold text-foreground">
            Plan vigente
          </h2>
          {plan ? (
            <p className="text-base font-medium text-foreground">
              {`Currículo ${plan.curriculumNumber} · Versión ${plan.version}`}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              No hay un plan de estudios marcado como vigente actualmente.
            </p>
          )}
          {plan && (
            <p className="text-sm text-muted-foreground">
              {`Registrado el ${formatDate(plan.createdAt)}`}
            </p>
          )}
        </div>
        {plan && (
          <div>
            <StatusBadge status="CURRENT" />
          </div>
        )}
      </div>
    </section>
  );
}
