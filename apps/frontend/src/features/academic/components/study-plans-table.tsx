import { Link } from '@tanstack/react-router';
import type { StudyPlanDto, StudyPlanListResponse } from '@sigoa/shared';
import { Can } from '@/components/common/can';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/date';

export interface StudyPlansTableProps {
  readonly data: StudyPlanListResponse;
  readonly isPromotingId: string | null;
  readonly onPageChange: (page: number) => void;
  readonly onRequestMarkCurrent: (plan: StudyPlanDto) => void;
}

export function StudyPlansTable({
  data,
  isPromotingId,
  onPageChange,
  onRequestMarkCurrent,
}: StudyPlansTableProps) {
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <section
      aria-labelledby="study-plans-table-heading"
      className="space-y-4 rounded-lg border border-border bg-card p-6 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id="study-plans-table-heading" className="text-lg font-semibold text-foreground">
          Versiones de planes de estudio
        </h2>
        <p className="text-sm text-muted-foreground">
          Historial de currículos y versiones del programa. Los planes históricos se conservan como
          referencia y pueden volver a marcarse como vigentes.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Currículo
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Versión
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Estado
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Registrado
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.items.map((plan) => (
              <tr key={plan.id}>
                <td className="py-3 pr-4 font-medium text-foreground">
                  {`Currículo ${plan.curriculumNumber}`}
                </td>
                <td className="py-3 pr-4 text-foreground">{`Versión ${plan.version}`}</td>
                <td className="py-3 pr-4">
                  <StatusBadge status={plan.status} />
                </td>
                <td className="py-3 pr-4 text-muted-foreground">{formatDate(plan.createdAt)}</td>
                <td className="py-3 text-right">
                  <div className="inline-flex flex-wrap items-center justify-end gap-2">
                    <Button asChild variant="outline" size="sm">
                      <Link
                        to="/planes-estudio/$planId/cursos"
                        params={{ planId: plan.id }}
                        aria-label={`Ver cursos del currículo ${plan.curriculumNumber} versión ${plan.version}`}
                      >
                        Ver cursos
                      </Link>
                    </Button>
                    <Can permission="matriz.ver">
                      <Button asChild variant="outline" size="sm">
                        <Link
                          to="/planes-estudio/$planId/matriz"
                          params={{ planId: plan.id }}
                          aria-label={`Matriz de alineamiento del currículo ${plan.curriculumNumber} versión ${plan.version}`}
                        >
                          Matriz de alineamiento
                        </Link>
                      </Button>
                    </Can>
                    <Can permission="academico.editar">
                      {plan.status === 'HISTORICAL' ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isPromotingId === plan.id}
                          aria-label={`Marcar como vigente el currículo ${plan.curriculumNumber} versión ${plan.version}`}
                          onClick={() => onRequestMarkCurrent(plan)}
                        >
                          {isPromotingId === plan.id ? 'Marcando…' : 'Marcar como vigente'}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Vigente actual</span>
                      )}
                    </Can>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border pt-4">
          <p className="text-sm text-muted-foreground">{`Página ${data.page} de ${totalPages}`}</p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page <= 1}
              onClick={() => onPageChange(data.page - 1)}
            >
              Anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page >= totalPages}
              onClick={() => onPageChange(data.page + 1)}
            >
              Siguiente
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
