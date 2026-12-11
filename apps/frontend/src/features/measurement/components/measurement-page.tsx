import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { MeasurementRecordDetailDto } from '@sigoa/shared';
import { ArrowLeft, FileText, Play } from 'lucide-react';
import { BlockedHint } from '@/components/common/blocked-hint';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { FlowTourButton, tourAnchor } from '@/features/onboarding';
import { usePermission } from '@/hooks/use-permission';
import { ApiError } from '@/lib/api-error';
import { useCourseMeasurement, useInitiateMeasurement, useInstrument } from '../hooks';
import { getMeasurementErrorMessage } from '../lib/measurement-error-message';
import { MeasurementActions } from './measurement-actions';
import { MeasurementGrid } from './measurement-grid';
import { NotEvaluatedDialog } from './not-evaluated-dialog';

export interface MeasurementPageProps {
  readonly offeringId: string;
  readonly instrumentId: string;
}

export function MeasurementPage({ offeringId, instrumentId }: MeasurementPageProps) {
  const { allowed: canRegister } = usePermission('medicion.registrar', 'OWN');
  const query = useCourseMeasurement(offeringId, instrumentId);
  const initiateMutation = useInitiateMeasurement();
  const instrumentQuery = useInstrument(instrumentId);
  const isInstrumentUnapproved =
    instrumentQuery.data !== undefined && instrumentQuery.data.status !== 'APPROVED';
  const [notEvaluatedTarget, setNotEvaluatedTarget] = useState<MeasurementRecordDetailDto | null>(
    null,
  );

  const backLink = (
    <>
      <FlowTourButton screen="/cursos-semestre/$offeringId/medicion/$instrumentId" />
      <Button asChild variant="outline" size="sm">
        <Link to="/cursos-semestre/$offeringId/instrumentos" params={{ offeringId }}>
          <ArrowLeft className="mr-1.5 size-4" aria-hidden="true" />
          Volver a instrumentos
        </Link>
      </Button>
    </>
  );

  if (query.isPending) {
    return <LoadingState message="Cargando registro de medición…" />;
  }

  if (query.isError) {
    const isNotStarted = query.error instanceof ApiError && query.error.status === 404;
    const isForbidden = query.error instanceof ApiError && query.error.status === 403;

    if (isNotStarted) {
      return (
        <div className="space-y-6">
          <PageHeader
            title="Registro de medición"
            description="Inicia la medición para cargar a todos los estudiantes matriculados."
            actions={backLink}
          />
          <EmptyState
            title="El registro de este instrumento aún no se inició"
            description="Al iniciar se cargarán todos los estudiantes matriculados en el curso."
            action={
              isInstrumentUnapproved ? (
                <BlockedHint
                  reason="El instrumento aún no está Aprobado: el Presidente del Comité debe aprobarlo antes de medir."
                  action={{
                    to: `/cursos-semestre/${offeringId}/instrumentos`,
                    label: 'Ver instrumentos',
                  }}
                />
              ) : canRegister ? (
                <div className="space-y-3">
                  <Button
                    type="button"
                    disabled={initiateMutation.isPending}
                    onClick={() => {
                      void initiateMutation
                        .mutateAsync({ courseOfferingId: offeringId, instrumentId })
                        .then(() => query.refetch());
                    }}
                  >
                    <Play className="mr-1.5 size-4" aria-hidden="true" />
                    {initiateMutation.isPending ? 'Iniciando registro…' : 'Iniciar registro'}
                  </Button>
                  {initiateMutation.isError ? (
                    <p role="alert" className="text-sm text-destructive">
                      {getMeasurementErrorMessage(
                        initiateMutation.error,
                        'No se pudo iniciar el registro de medición.',
                      )}
                    </p>
                  ) : null}
                </div>
              ) : undefined
            }
          />
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <PageHeader title="Registro de medición" actions={backLink} />
        <ErrorState
          title={isForbidden ? 'Acceso denegado' : 'No se pudo cargar la medición'}
          message={getMeasurementErrorMessage(
            query.error,
            'Ocurrió un error al consultar la medición del curso.',
          )}
          onRetry={isForbidden ? undefined : () => void query.refetch()}
        />
      </div>
    );
  }

  const data = query.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Medición: ${data.instrument.title} (v${data.instrument.version})`}
        description={`${data.courseOffering.courseName} · Semestre ${data.courseOffering.semesterCode} · Umbral de logro: ${data.threshold}/20`}
        actions={
          <div className="flex flex-wrap gap-2">
            {backLink}
            {data.measurement.status === 'REVIEWED' ? (
              <Button asChild size="sm">
                <Link
                  to="/cursos-semestre/$offeringId/medicion/$instrumentId/anexo-11"
                  params={{ offeringId, instrumentId }}
                >
                  <FileText className="mr-1.5 size-4" aria-hidden="true" />
                  Ver Anexo 11
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />
      <div {...tourAnchor('measurement-actions')}>
        <MeasurementActions measurement={data.measurement} />
      </div>
      <MeasurementGrid
        data={data}
        canRegister={canRegister && data.measurement.status === 'IN_PROGRESS'}
        onOpenNotEvaluated={(record) => setNotEvaluatedTarget(record)}
      />
      <NotEvaluatedDialog
        open={notEvaluatedTarget !== null}
        measurementId={data.measurement.id}
        record={notEvaluatedTarget}
        onOpenChange={(open) => {
          if (!open) {
            setNotEvaluatedTarget(null);
          }
        }}
      />
    </div>
  );
}
