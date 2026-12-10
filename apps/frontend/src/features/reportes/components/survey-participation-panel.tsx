import { useId } from 'react';
import type { DashboardResponseDto } from '@sigoa/shared';
import { EmptyState } from '@/components/common/empty-state';
import { StatusBadge } from '@/components/common/status-badge';

export interface SurveyParticipationPanelProps {
  readonly surveys: NonNullable<DashboardResponseDto['surveyParticipation']>;
}

const PERCENT_FORMATTER = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });

/** Participación de las encuestas más recientes: respondidas sobre invitadas. */
export function SurveyParticipationPanel({ surveys }: SurveyParticipationPanelProps) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h2 id={headingId} className="text-lg font-semibold">
        Participación por encuesta
      </h2>
      {surveys.length === 0 ? (
        <EmptyState
          title="Sin encuestas publicadas"
          description="Cuando se publique una encuesta verás aquí su participación."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Participación por encuesta</caption>
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Encuesta
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Estado
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Invitados
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-medium">
                  Respondidas
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Participación
                </th>
              </tr>
            </thead>
            <tbody>
              {surveys.map((survey) => (
                <tr key={survey.surveyId} className="border-b border-border last:border-0">
                  <td className="py-2 pr-4">{survey.title}</td>
                  <td className="py-2 pr-4">
                    <StatusBadge status={survey.status} />
                  </td>
                  <td className="py-2 pr-4 text-right">{survey.invited}</td>
                  <td className="py-2 pr-4 text-right">{survey.answered}</td>
                  <td className="py-2 text-right font-medium">
                    {PERCENT_FORMATTER.format(survey.percentage)} %
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
