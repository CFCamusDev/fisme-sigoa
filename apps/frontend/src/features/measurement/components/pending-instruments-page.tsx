import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { INSTRUMENT_LIST_DEFAULT_PAGE } from '@sigoa/shared';
import { ClipboardCheck } from 'lucide-react';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiError } from '@/lib/api-error';
import { formatDate } from '@/lib/date';
import { usePendingInstruments } from '../hooks';
import { formatInstrumentMaxScore } from '../lib/format-instrument-max-score';
import { formatInstrumentType, getInstrumentErrorMessage } from '../lib/instrument-error-message';
import { FlowTourButton, tourAnchor } from '@/features/onboarding';

const INTEGER_FORMATTER = new Intl.NumberFormat('es-PE');

export function PendingInstrumentsPage() {
  const [page, setPage] = useState(INSTRUMENT_LIST_DEFAULT_PAGE);
  const query = usePendingInstruments(page);

  if (query.isPending) {
    return <LoadingState message="Cargando instrumentos pendientes de aprobación…" />;
  }

  if (query.isError || !query.data) {
    const isForbidden = query.error instanceof ApiError && query.error.status === 403;

    return (
      <ErrorState
        title={isForbidden ? 'Acceso denegado' : 'No se pudieron cargar los instrumentos'}
        message={getInstrumentErrorMessage(
          query.error,
          'Ocurrió un error al consultar la bandeja de instrumentos por aprobar.',
        )}
        onRetry={isForbidden ? undefined : () => void query.refetch()}
      />
    );
  }

  const { items, total, pageSize } = query.data;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Instrumentos por aprobar"
        description="Revisa los instrumentos enviados por los docentes antes de aprobarlos u observarlos."
        actions={<FlowTourButton screen="/instrumentos-por-aprobar" />}
      />

      <div {...tourAnchor('instruments-pending-list')}>
        {items.length === 0 ? (
          <EmptyState
            icon={<ClipboardCheck className="size-10 text-muted-foreground" aria-hidden="true" />}
            title="No hay instrumentos pendientes de aprobación"
            description="Cuando un docente envíe un instrumento a revisión, aparecerá en esta bandeja."
          />
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-card text-card-foreground">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Curso</TableHead>
                    <TableHead>Semestre</TableHead>
                    <TableHead>Instrumento</TableHead>
                    <TableHead className="text-right">Criterios</TableHead>
                    <TableHead className="text-right">Puntaje máx.</TableHead>
                    <TableHead>Enviado el</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium">{item.courseName}</TableCell>
                      <TableCell className="text-muted-foreground">{item.semesterCode}</TableCell>
                      <TableCell>
                        <div className="space-y-0.5">
                          <p className="font-medium">{item.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {formatInstrumentType(item.type)} · Versión{' '}
                            {INTEGER_FORMATTER.format(item.version)}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {INTEGER_FORMATTER.format(item.criteriaCount)}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatInstrumentMaxScore(item.type, item.maxScore)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {formatDate(item.updatedAt)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={item.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" asChild>
                          <Link to="/instrumentos/$instrumentId" params={{ instrumentId: item.id }}>
                            Revisar
                          </Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {totalPages > 1 ? (
              <div className="flex items-center justify-between gap-4">
                <p className="text-sm text-muted-foreground">
                  Página {INTEGER_FORMATTER.format(page)} de {INTEGER_FORMATTER.format(totalPages)}{' '}
                  · {INTEGER_FORMATTER.format(total)} pendientes
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
