import { useState } from 'react';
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
import { VerifyIntegritySection } from './verify-integrity-section';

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
  // El detalle se abre por secuencia: al ir al registro alterado se filtra por ella y el detalle
  // aparece cuando el registro llega, sin efectos que escriban estado.
  const [selectedSequence, setSelectedSequence] = useState<string | null>(null);
  const query = useAuditLog({ ...filters, page });
  const data = query.data;
  const selected = data?.items.find((item) => item.sequence === selectedSequence) ?? null;

  const viewRecord = (sequence: string) => {
    setFilters({ sequence });
    setPage(1);
    setSelectedSequence(sequence);
  };

  const applyFilters = (values: AuditFiltersFormValues) => {
    setSelectedSequence(null);
    setFilters(toAppliedFilters(values));
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Auditoría"
        description="Bitácora inalterable de los cambios del sistema, con el estado antes y después de cada uno."
      />

      <VerifyIntegritySection onViewRecord={viewRecord} />

      {filters.sequence && (
        <p className="text-sm text-muted-foreground">
          {`Mostrando solo el registro ${filters.sequence}. `}
          <button
            type="button"
            className="text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            onClick={() => {
              setFilters({});
              setPage(1);
            }}
          >
            Quitar filtro
          </button>
        </p>
      )}

      <AuditFiltersForm
        initialActor={filters.actor}
        resolvedActorName={
          filters.actor
            ? (data?.items.find((item) => item.actor === filters.actor)?.actorName ?? null)
            : null
        }
        onApply={applyFilters}
        onClear={() => {
          setSelectedSequence(null);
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
          highlightSequence={filters.sequence}
          onPageChange={(next) => {
            setSelectedSequence(null);
            setPage(next);
          }}
          onSelect={(item) => setSelectedSequence(item.sequence)}
        />
      )}

      <AuditDetailDialog item={selected} onClose={() => setSelectedSequence(null)} />
    </div>
  );
}
