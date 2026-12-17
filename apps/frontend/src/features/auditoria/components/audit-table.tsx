import type { AuditLogItemDto, AuditLogPageDto } from '@sigoa/shared';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/date';
import { labelEntityType } from '../lib/audit-labels';
import { AUDIT_ACTION_LABELS } from '../types/audit-action-labels';

const NUMBER_FORMAT = new Intl.NumberFormat('es-PE');

export interface AuditTableProps {
  readonly data: AuditLogPageDto;
  readonly isFetching: boolean;
  readonly highlightSequence?: string | undefined;
  readonly onPageChange: (page: number) => void;
  readonly onSelect: (item: AuditLogItemDto) => void;
}

export function AuditTable({
  data,
  isFetching,
  highlightSequence,
  onPageChange,
  onSelect,
}: AuditTableProps) {
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <section
      aria-labelledby="audit-table-heading"
      aria-busy={isFetching}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id="audit-table-heading" className="text-lg font-semibold text-foreground">
          Registros de auditoría
        </h2>
        <p className="text-sm text-muted-foreground">
          {`${NUMBER_FORMAT.format(data.total)} registro(s), del más reciente al más antiguo.`}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">Registros de auditoría</caption>
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                N.º
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Fecha y hora
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Usuario
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Acción
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Entidad
              </th>
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">Detalle</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.items.map((item) => (
              <tr
                key={item.id}
                className={item.sequence === highlightSequence ? 'bg-muted' : undefined}
              >
                <td className="py-3 pr-4 font-mono text-foreground">{item.sequence}</td>
                <td className="py-3 pr-4 text-foreground">{formatDateTime(item.occurredAt)}</td>
                <td className="py-3 pr-4 text-foreground">
                  {item.actorName ?? <span className="font-mono">{item.actor}</span>}
                </td>
                <td className="py-3 pr-4 text-foreground">{AUDIT_ACTION_LABELS[item.action]}</td>
                <td className="py-3 pr-4 text-foreground">
                  {item.entityLabel
                    ? `${labelEntityType(item.entity)} ${item.entityLabel}`
                    : `${labelEntityType(item.entity)} · registro no disponible`}
                </td>
                <td className="py-3 text-right">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onSelect(item)}
                    aria-label={`Ver detalle del registro ${item.sequence}`}
                  >
                    Ver detalle
                  </Button>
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
              disabled={data.page <= 1 || isFetching}
              onClick={() => onPageChange(data.page - 1)}
            >
              Anterior
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={data.page >= totalPages || isFetching}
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
