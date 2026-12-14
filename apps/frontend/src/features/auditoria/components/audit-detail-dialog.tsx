import type { AuditLogItemDto } from '@sigoa/shared';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatDateTime } from '@/lib/date';
import {
  diffAuditSnapshots,
  formatAuditValue,
  labelAuditField,
  labelEntityType,
} from '../lib/audit-labels';
import { AUDIT_ACTION_LABELS } from '../types/audit-action-labels';

export interface AuditDetailDialogProps {
  readonly item: AuditLogItemDto | null;
  readonly onClose: () => void;
}

function JsonBlock({ title, value }: { readonly title: string; readonly value: unknown }) {
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      {value === null || value === undefined ? (
        <p className="text-sm text-muted-foreground">Sin datos</p>
      ) : (
        <pre
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- permite desplazar con teclado
          tabIndex={0}
          className="max-h-72 overflow-auto rounded-md border border-border bg-card p-3 font-mono text-xs text-card-foreground"
        >
          {JSON.stringify(value, null, 2)}
        </pre>
      )}
    </div>
  );
}

function formatEntityHeading(item: AuditLogItemDto): string {
  const typeLabel = labelEntityType(item.entity);
  return item.entityLabel
    ? `${typeLabel} ${item.entityLabel}`
    : `${typeLabel} · registro no disponible`;
}

/** Detalle de un registro: resumen legible, cambios campo por campo y datos técnicos plegados (CA7). */
export function AuditDetailDialog({ item, onClose }: AuditDetailDialogProps) {
  const changes = item ? diffAuditSnapshots(item.before, item.after) : [];
  const entityHeading = item ? formatEntityHeading(item) : '';

  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        {item && (
          <>
            <DialogHeader>
              <DialogTitle>{`Registro ${item.sequence}`}</DialogTitle>
              <DialogDescription>
                {`${AUDIT_ACTION_LABELS[item.action]} · ${entityHeading} · ${formatDateTime(item.occurredAt)}`}
              </DialogDescription>
            </DialogHeader>

            <dl className="grid gap-x-6 gap-y-2 rounded-md border border-border bg-card p-3 text-sm text-card-foreground sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Usuario</dt>
                <dd className="font-medium text-foreground">{item.actorName ?? item.actor}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Entidad</dt>
                <dd className="font-medium text-foreground">{entityHeading}</dd>
              </div>
            </dl>

            <section aria-labelledby="audit-changes-heading" className="space-y-2">
              <h3 id="audit-changes-heading" className="text-sm font-semibold text-foreground">
                Cambios
              </h3>
              {changes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Sin cambios de campos registrados en este evento.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-md border border-border bg-card text-card-foreground">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-b border-border text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-medium">
                          Campo
                        </th>
                        <th scope="col" className="px-3 py-2 font-medium">
                          Antes
                        </th>
                        <th scope="col" className="px-3 py-2 font-medium">
                          Después
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {changes.map((row) => (
                        <tr key={row.field}>
                          <th scope="row" className="px-3 py-2 font-medium text-foreground">
                            {labelAuditField(item.entity, row.field)}
                          </th>
                          <td className="px-3 py-2 text-muted-foreground">
                            {row.before === undefined
                              ? '—'
                              : formatAuditValue(row.field, row.before)}
                          </td>
                          <td className="px-3 py-2 text-foreground">
                            {row.after === undefined ? '—' : formatAuditValue(row.field, row.after)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <details className="rounded-md border border-border bg-muted p-3 text-foreground">
              <summary className="cursor-pointer text-sm font-semibold text-foreground">
                Datos técnicos
              </summary>
              <div className="mt-3 space-y-4">
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">Identificador del actor</dt>
                    <dd className="font-mono text-foreground">{item.actor}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Dirección IP</dt>
                    <dd className="font-mono text-foreground">{item.ip ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Identificador de la entidad</dt>
                    <dd className="font-mono text-foreground">{item.entityId}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Identificador de la petición</dt>
                    <dd className="font-mono text-foreground">{item.requestId ?? '—'}</dd>
                  </div>
                </dl>

                <div className="grid gap-4 md:grid-cols-2">
                  <JsonBlock title="Antes (JSON)" value={item.before} />
                  <JsonBlock title="Después (JSON)" value={item.after} />
                </div>

                <dl className="space-y-2 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Hash del registro anterior</dt>
                    <dd className="break-all font-mono text-xs text-foreground">
                      {item.previousHash ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Hash del registro</dt>
                    <dd className="break-all font-mono text-xs text-foreground">{item.hash}</dd>
                  </div>
                </dl>
              </div>
            </details>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
