import type { BackupDto, BackupPageDto } from '@sigoa/shared';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/date';
import { BACKUP_FAILURE_LABELS, BACKUP_TYPE_LABELS, formatFileSize } from '../types/backup-labels';

const NUMBER_FORMAT = new Intl.NumberFormat('es-PE');

export interface BackupsTableProps {
  readonly data: BackupPageDto;
  readonly isFetching: boolean;
  /** Identificador del backup que se está descargando, para deshabilitar solo su botón. */
  readonly downloadingId: string | null;
  readonly onPageChange: (page: number) => void;
  readonly onDownload: (backup: BackupDto) => void;
}

function StatusCell({ backup }: { readonly backup: BackupDto }) {
  if (backup.status === 'IN_PROGRESS') {
    return <StatusBadge status="IN_PROGRESS" label="En curso" />;
  }
  if (backup.status === 'FAILED') {
    return (
      <div className="space-y-1">
        <StatusBadge status="FAILED" />
        {backup.failureReason && (
          <p className="text-small text-muted-foreground">
            {BACKUP_FAILURE_LABELS[backup.failureReason]}
          </p>
        )}
      </div>
    );
  }
  return <StatusBadge status="COMPLETED" />;
}

function ActionCell({
  backup,
  downloadingId,
  onDownload,
}: {
  readonly backup: BackupDto;
  readonly downloadingId: string | null;
  readonly onDownload: (backup: BackupDto) => void;
}) {
  if (backup.status !== 'COMPLETED') {
    return <span className="text-muted-foreground">—</span>;
  }
  if (!backup.fileAvailable) {
    return <span className="text-sm text-muted-foreground">Archivo no disponible</span>;
  }
  const downloading = downloadingId === backup.id;
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={downloading}
      onClick={() => onDownload(backup)}
      aria-label={`Descargar el backup del ${formatDateTime(backup.startedAt)}`}
    >
      {downloading ? 'Descargando…' : 'Descargar'}
    </Button>
  );
}

export function BackupsTable({
  data,
  isFetching,
  downloadingId,
  onPageChange,
  onDownload,
}: BackupsTableProps) {
  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <section
      aria-labelledby="backups-table-heading"
      aria-busy={isFetching}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id="backups-table-heading" className="text-lg font-semibold text-foreground">
          Historial de backups
        </h2>
        <p className="text-sm text-muted-foreground">
          {`${NUMBER_FORMAT.format(data.total)} backup(s), del más reciente al más antiguo.`}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">Historial de backups</caption>
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Fecha y hora
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Tipo
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Estado
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Tamaño
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Solicitado por
              </th>
              <th scope="col" className="py-2 font-medium">
                <span className="sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.items.map((backup) => (
              <tr key={backup.id}>
                <td className="py-3 pr-4 text-foreground">{formatDateTime(backup.startedAt)}</td>
                <td className="py-3 pr-4 text-foreground">{BACKUP_TYPE_LABELS[backup.type]}</td>
                <td className="py-3 pr-4">
                  <StatusCell backup={backup} />
                </td>
                <td className="py-3 pr-4 text-foreground">{formatFileSize(backup.sizeBytes)}</td>
                <td className="py-3 pr-4 text-foreground">
                  {backup.requestedByName ?? (backup.type === 'AUTOMATIC' ? 'Sistema' : '—')}
                </td>
                <td className="py-3 text-right">
                  <ActionCell
                    backup={backup}
                    downloadingId={downloadingId}
                    onDownload={onDownload}
                  />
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
