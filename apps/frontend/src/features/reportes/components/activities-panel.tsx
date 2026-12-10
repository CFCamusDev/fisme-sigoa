import { useId } from 'react';
import { CalendarClock, TriangleAlert } from 'lucide-react';
import type { DashboardResponseDto } from '@sigoa/shared';
import { EmptyState } from '@/components/common/empty-state';
import { formatDate } from '@/lib/date';

export interface ActivitiesPanelProps {
  readonly activities: NonNullable<DashboardResponseDto['activities']>;
  readonly upcomingDays: number;
}

/** Actividades vencidas y próximas del cronograma (CA1). El tipo va en texto con ícono. */
export function ActivitiesPanel({ activities, upcomingDays }: ActivitiesPanelProps) {
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id={headingId} className="text-lg font-semibold">
          Actividades del cronograma
        </h2>
        <p className="text-small text-muted-foreground">
          Vencidas y las que vencen en los próximos {upcomingDays} días, de las ejecuciones
          vigentes.
        </p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-md border border-danger-border bg-danger-soft p-3 text-danger">
          <dt className="flex items-center gap-2 text-label font-semibold">
            <TriangleAlert className="size-4" aria-hidden="true" />
            Vencidas
          </dt>
          <dd className="text-h2 font-semibold">{activities.overdue}</dd>
        </div>
        <div className="rounded-md border border-info-border bg-info-soft p-3 text-info">
          <dt className="flex items-center gap-2 text-label font-semibold">
            <CalendarClock className="size-4" aria-hidden="true" />
            Próximas
          </dt>
          <dd className="text-h2 font-semibold">{activities.upcoming}</dd>
        </div>
      </dl>

      {activities.items.length === 0 ? (
        <EmptyState
          title="Sin actividades por atender"
          description="No hay actividades vencidas ni próximas a vencer."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Actividades vencidas y próximas</caption>
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">
                  Tipo
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Actividad
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Ejecución
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Responsable
                </th>
                <th scope="col" className="py-2 font-medium">
                  Fecha fin
                </th>
              </tr>
            </thead>
            <tbody>
              {activities.items.map((item) => (
                <tr key={item.id} className="border-b border-border last:border-0">
                  <td className="py-2 pr-4 font-medium">
                    {item.kind === 'OVERDUE' ? 'Vencida' : 'Próxima'}
                  </td>
                  <td className="py-2 pr-4">
                    {item.number}. {item.activity}
                  </td>
                  <td className="py-2 pr-4">{item.executionName}</td>
                  <td className="py-2 pr-4">{item.responsible}</td>
                  <td className="py-2">{formatDate(item.endDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
