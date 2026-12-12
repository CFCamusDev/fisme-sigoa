import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { PENDING_REVIEW_DEFAULT_PAGE } from '@sigoa/shared';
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
import { usePendingReviewMeasurements } from '../hooks';
import { FlowTourButton, tourAnchor } from '@/features/onboarding';

const INTEGER_FORMATTER = new Intl.NumberFormat('es-PE');

export function PendingReviewMeasurementsPage() {
  const [page, setPage] = useState(PENDING_REVIEW_DEFAULT_PAGE);
  const query = usePendingReviewMeasurements(page);

  if (query.isPending) {
    return <LoadingState message="Cargando mediciones por revisar…" />;
  }

  if (query.isError || !query.data) {
    const isForbidden = query.error instanceof ApiError && query.error.status === 403;

    return (
      <ErrorState
        title={isForbidden ? 'Acceso denegado' : 'No se pudieron cargar las mediciones'}
        message={
          isForbidden
            ? 'No tienes permiso para revisar mediciones.'
            : 'Ocurrió un error al consultar la bandeja de mediciones por revisar.'
        }
        onRetry={isForbidden ? undefined : () => void query.refetch()}
      />
    );
  }

  const { items, total, pageSize } = query.data;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Mediciones por revisar"
        description="Revisa las mediciones enviadas por los docentes: márcalas como revisadas o devuélvelas con observaciones."
        actions={<FlowTourButton screen="/mediciones-por-revisar" />}
      />

      {items.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="size-10 text-muted-foreground" aria-hidden="true" />}
          title="No hay mediciones pendientes de revisión"
          description="Cuando un docente envíe una medición a revisión, aparecerá en esta bandeja."
        />
      ) : (
        <div className="space-y-4">
          <div
            className="rounded-lg border border-border bg-card text-card-foreground"
            {...tourAnchor('measurements-pending-list')}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Curso</TableHead>
                  <TableHead>Semestre</TableHead>
                  <TableHead>Instrumento</TableHead>
                  <TableHead>Enviada el</TableHead>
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
                        <p className="font-medium">{item.instrumentTitle}</p>
                        <p className="text-xs text-muted-foreground">
                          Versión {INTEGER_FORMATTER.format(item.instrumentVersion)}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDate(item.submittedAt)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={item.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" asChild>
                        <Link
                          to="/cursos-semestre/$offeringId/medicion/$instrumentId"
                          params={{
                            offeringId: item.courseOfferingId,
                            instrumentId: item.instrumentId,
                          }}
                        >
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
                Página {INTEGER_FORMATTER.format(page)} de {INTEGER_FORMATTER.format(totalPages)} ·{' '}
                {INTEGER_FORMATTER.format(total)} pendientes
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
  );
}
