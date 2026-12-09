import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type { PlanAssessmentViewDto } from '@sigoa/shared';

export interface PlanAssessmentSummaryProps {
  readonly attributes: PlanAssessmentViewDto['attributes'];
}

export function PlanAssessmentSummary({ attributes }: PlanAssessmentSummaryProps) {
  return (
    <section
      aria-label="Resumen de pesos por atributo"
      className="rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h2 className="text-sm font-semibold text-foreground">Resumen de pesos por AG</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {attributes.map((attr) => {
          const isComplete = attr.weightSum === 100;
          return (
            <div
              key={attr.id}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs"
            >
              {isComplete ? (
                <CheckCircle2 className="size-3.5 text-success" aria-hidden="true" />
              ) : (
                <AlertCircle className="size-3.5 text-danger" aria-hidden="true" />
              )}
              <span className="font-medium text-foreground">{attr.code}:</span>
              <span className={isComplete ? 'text-success' : 'text-danger'}>
                {attr.weightSum} %
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
