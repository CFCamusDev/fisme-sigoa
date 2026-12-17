import type { BackupDto } from '@sigoa/shared';
import { useState } from 'react';
import { Can } from '@/components/common/can';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-error';
import { useBackups } from '../hooks/use-backups';
import { useDownloadBackup } from '../hooks/use-download-backup';
import { useExecuteBackup } from '../hooks/use-execute-backup';
import { BackupsTable } from './backups-table';

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export interface BackupsPageProps {
  /** Intervalo de sondeo mientras hay un backup en curso; ajustable para las pruebas. */
  readonly pollIntervalMs?: number;
}

/**
 * Backups de la base de datos (HU-072, RF-072). Historial con estado, tamaño y solicitante,
 * ejecución de un backup manual (solo uno a la vez) y descarga de los completos.
 */
export function BackupsPage({ pollIntervalMs }: BackupsPageProps = {}) {
  const [page, setPage] = useState(1);
  const query = useBackups({ page }, pollIntervalMs === undefined ? {} : { pollIntervalMs });
  const execute = useExecuteBackup();
  const download = useDownloadBackup();
  const data = query.data;

  const inProgress = data?.items.some((item) => item.status === 'IN_PROGRESS') ?? false;
  // «Último backup» sobre la primera página (la más reciente); en otra página no se ofrece.
  const latest =
    data && data.page === 1
      ? data.items.find((item) => item.status === 'COMPLETED' && item.fileAvailable)
      : undefined;
  const downloadingId = download.isPending ? (download.variables ?? null) : null;

  const handleExecute = () => {
    execute.mutate(undefined, { onSuccess: () => setPage(1) });
  };
  const handleDownload = (backup: BackupDto) => download.mutate(backup.id);

  const executeConflict = execute.error instanceof ApiError && execute.error.status === 409;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Backups"
        description="Copias de seguridad de la base de datos del sistema: ejecuta una manual y descarga las completas."
        actions={
          <>
            {latest && (
              <Button
                type="button"
                variant="outline"
                disabled={download.isPending}
                onClick={() => handleDownload(latest)}
              >
                {downloadingId === latest.id ? 'Descargando…' : 'Descargar el último backup'}
              </Button>
            )}
            <Can permission="backup.ejecutar" scope="GLOBAL">
              <Button
                type="button"
                disabled={execute.isPending || inProgress}
                onClick={handleExecute}
              >
                {execute.isPending ? 'Iniciando…' : 'Ejecutar backup ahora'}
              </Button>
            </Can>
          </>
        }
      />

      {inProgress && (
        <p role="status" className="text-sm text-muted-foreground">
          Hay un backup en curso. La lista se actualiza sola cuando termina.
        </p>
      )}
      {executeConflict && (
        <p role="status" className="text-sm text-foreground">
          Ya había un backup en curso; no se inició otro. Espera a que termine.
        </p>
      )}
      {execute.isError && !executeConflict && (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(execute.error, 'No se pudo iniciar el backup. Inténtalo de nuevo.')}
        </p>
      )}
      {download.isError && (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(download.error, 'No se pudo descargar el backup. Inténtalo de nuevo.')}
        </p>
      )}

      {query.isPending ? (
        <LoadingState message="Cargando backups..." />
      ) : query.isError || !data ? (
        <ErrorState
          title="No se pudieron cargar los backups"
          message={getErrorMessage(
            query.error,
            'No se pudo cargar el historial. Inténtalo de nuevo.',
          )}
          onRetry={() => void query.refetch()}
        />
      ) : data.items.length === 0 ? (
        <EmptyState
          title="Aún no hay backups"
          description="Cuando se ejecute un backup, manual o automático, aparecerá aquí."
        />
      ) : (
        <BackupsTable
          data={data}
          isFetching={query.isFetching}
          downloadingId={downloadingId}
          onPageChange={setPage}
          onDownload={handleDownload}
        />
      )}
    </div>
  );
}
