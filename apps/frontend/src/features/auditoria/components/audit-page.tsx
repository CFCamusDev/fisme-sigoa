import { useState } from 'react';
import type { AuditLogItemDto } from '@sigoa/shared';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { ApiError } from '@/lib/api-error';
import { useAuditLog } from '../hooks/use-audit-log';
import {
  toAppliedFilters,
  type AppliedAuditFilters,
  type AuditFiltersFormValues,
} from '../schemas/audit-filters';
import { AuditDetailDialog } from './audit-detail-dialog';
import { AuditFiltersForm } from './audit-filters-form';
import { AuditTable } from './audit-table';

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return 'No se pudo cargar la auditoría. Inténtalo de nuevo.';
}

/**
 * Consulta de la auditoría (HU-071, RF-071). Solo lectura: filtros por usuario, entidad, acción y
 * fecha, y el detalle antes/después de cada registro.
 */
export function AuditPage() {
  const [filters, setFilters] = useState<AppliedAuditFilters>({});
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditLogItemDto | null>(null);
  const query = useAuditLog({ ...filters, page });
  const data = query.data;

  const applyFilters = (values: AuditFiltersFormValues) => {
    setFilters(toAppliedFilters(values));
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Auditoría"
        description="Bitácora inalterable de los cambios del sistema, con el estado antes y después de cada uno."
      />

      <AuditFiltersForm
        disabled={query.isPending}
        onApply={applyFilters}
        onClear={() => {
          setFilters({});
          setPage(1);
        }}
      />

      {query.isPending ? (
        <LoadingState message="Cargando auditoría..." />
      ) : query.isError || !data ? (
        <ErrorState
          title="No se pudo cargar la auditoría"
          message={getErrorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : data.items.length === 0 ? (
        <EmptyState
          title="Sin registros"
          description="No hay registros de auditoría que coincidan con los filtros."
        />
      ) : (
        <AuditTable
          data={data}
          isFetching={query.isFetching}
          onPageChange={setPage}
          onSelect={setSelected}
        />
      )}

      <AuditDetailDialog item={selected} onClose={() => setSelected(null)} />
    </div>
  );
}
