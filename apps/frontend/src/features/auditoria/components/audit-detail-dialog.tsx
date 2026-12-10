import type { AuditLogItemDto } from '@sigoa/shared';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatDateTime } from '@/lib/date';
import { AUDIT_ACTION_LABELS } from '../types/audit-action-labels';

export interface AuditDetailDialogProps {
  readonly item: AuditLogItemDto | null;
  readonly onClose: () => void;
}

function JsonBlock({ title, value }: { readonly title: string; readonly value: unknown }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {value === null || value === undefined ? (
        <p className="text-sm text-muted-foreground">Sin datos</p>
      ) : (
        <pre
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- permite desplazar con teclado
          tabIndex={0}
          className="max-h-72 overflow-auto rounded-md border border-border bg-muted p-3 font-mono text-xs text-foreground"
        >
          {JSON.stringify(value, null, 2)}
        </pre>
      )}
    </div>
  );
}

/** Detalle de un registro: estado antes y después, y los datos de la cadena de hashes (CA1). */
export function AuditDetailDialog({ item, onClose }: AuditDetailDialogProps) {
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg">
        {item && (
          <>
            <DialogHeader>
              <DialogTitle>{`Registro ${item.sequence}`}</DialogTitle>
              <DialogDescription>
                {`${AUDIT_ACTION_LABELS[item.action]} · ${item.entity} · ${formatDateTime(item.occurredAt)}`}
              </DialogDescription>
            </DialogHeader>

            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Usuario</dt>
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
              <JsonBlock title="Antes" value={item.before} />
              <JsonBlock title="Después" value={item.after} />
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
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
