import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import type { InstrumentDto } from '@sigoa/shared';
import { Copy, Plus } from 'lucide-react';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { FlowTourButton, TourPreviewSlot, tourAnchor } from '@/features/onboarding';
import { usePermission } from '@/hooks/use-permission';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiError } from '@/lib/api-error';
import { useOfferingInstruments } from '../hooks';
import { formatInstrumentMaxScore } from '../lib/format-instrument-max-score';
import { formatInstrumentType, getInstrumentErrorMessage } from '../lib/instrument-error-message';
import { INSTRUMENT_ROW_ACTIONS, instrumentRowActionLabel } from '../lib/instrument-row-actions';
import { CreateInstrumentDialog } from './create-instrument-dialog';
import { InstrumentExamplePicker } from './instrument-example-picker';

export interface OfferingInstrumentsPageProps {
  readonly offeringId: string;
}

const INTEGER_FORMATTER = new Intl.NumberFormat('es-PE');

export function OfferingInstrumentsPage({ offeringId }: OfferingInstrumentsPageProps) {
  const { allowed: canEdit } = usePermission('instrumento.editar', 'OWN');
  const { allowed: canViewMeasurement } = usePermission('medicion.ver', 'OWN');
  const navigate = useNavigate();
  const query = useOfferingInstruments(offeringId);
  const [createOpen, setCreateOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  if (query.isPending) {
    return <LoadingState message="Cargando instrumentos del curso…" />;
  }

  if (query.isError || !query.data) {
    const isForbidden = query.error instanceof ApiError && query.error.status === 403;
    const isNotFound = query.error instanceof ApiError && query.error.status === 404;

    return (
      <ErrorState
        title={
          isForbidden
            ? 'Acceso denegado'
            : isNotFound
              ? 'Curso no encontrado'
              : 'No se pudieron cargar los instrumentos'
        }
        message={getInstrumentErrorMessage(
          query.error,
          'Ocurrió un error al consultar los instrumentos del curso.',
        )}
        onRetry={isForbidden || isNotFound ? undefined : () => void query.refetch()}
      />
    );
  }

  const { courseOffering, items } = query.data;
  const firstMeasurableId = canViewMeasurement
    ? items.find((item) => item.status === 'APPROVED')?.id
    : undefined;
  const headerTitle = courseOffering
    ? `Instrumentos de ${courseOffering.courseName}`
    : 'Instrumentos del curso';
  const headerDescription = courseOffering ? `Semestre ${courseOffering.semesterCode}` : undefined;

  const handleCreatedOrCopied = (instrument: InstrumentDto) => {
    void navigate({
      to: '/instrumentos/$instrumentId',
      params: { instrumentId: instrument.id },
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={headerTitle}
        description={headerDescription}
        actions={
          <div className="flex flex-wrap gap-2" {...tourAnchor('instrument-actions')}>
            <FlowTourButton screen="/cursos-semestre/$offeringId/instrumentos" />
            {canEdit && (
              <>
                <Button type="button" variant="outline" onClick={() => setPickerOpen(true)}>
                  <Copy className="mr-1.5 size-4" aria-hidden="true" />
                  Usar un ejemplo
                </Button>
                <Button type="button" onClick={() => setCreateOpen(true)}>
                  <Plus className="mr-1.5 size-4" aria-hidden="true" />
                  Crear instrumento
                </Button>
              </>
            )}
          </div>
        }
      />

      {items.length === 0 ? (
        <TourPreviewSlot id="row-actions-instruments" actions={INSTRUMENT_ROW_ACTIONS}>
          <EmptyState
            title="Este curso aún no tiene instrumentos"
            description="Crea un instrumento desde cero o parte de un ejemplo institucional."
          />
        </TourPreviewSlot>
      ) : (
        <div
          className="rounded-lg border border-border bg-card text-card-foreground"
          {...tourAnchor('instruments-table')}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Título</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Versión</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Puntaje máximo</TableHead>
                <TableHead>Criterios</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium">
                    <Link
                      to="/instrumentos/$instrumentId"
                      params={{ instrumentId: item.id }}
                      className="underline-offset-4 hover:underline"
                    >
                      {item.title}
                    </Link>
                  </TableCell>
                  <TableCell>{formatInstrumentType(item.type)}</TableCell>
                  <TableCell>v{item.version}</TableCell>
                  <TableCell>
                    <StatusBadge status={item.status} />
                  </TableCell>
                  <TableCell>{formatInstrumentMaxScore(item.type, item.maxScore)}</TableCell>
                  <TableCell>{INTEGER_FORMATTER.format(item.criteriaCount)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {item.status === 'APPROVED' && canViewMeasurement ? (
                        <Button size="sm" asChild>
                          <Link
                            {...(item.id === firstMeasurableId
                              ? tourAnchor('instrument-measure-link')
                              : {})}
                            to="/cursos-semestre/$offeringId/medicion/$instrumentId"
                            params={{ offeringId, instrumentId: item.id }}
                          >
                            {instrumentRowActionLabel('measure')}
                          </Link>
                        </Button>
                      ) : null}
                      <Button variant="outline" size="sm" asChild>
                        <Link to="/instrumentos/$instrumentId" params={{ instrumentId: item.id }}>
                          {instrumentRowActionLabel('open')}
                        </Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <CreateInstrumentDialog
        courseOfferingId={offeringId}
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={handleCreatedOrCopied}
      />

      <InstrumentExamplePicker
        courseOfferingId={offeringId}
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onCopied={handleCreatedOrCopied}
      />
    </div>
  );
}
