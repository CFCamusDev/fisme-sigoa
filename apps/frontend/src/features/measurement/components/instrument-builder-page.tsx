import { useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { SaveInstrumentCriteriaRequestDto } from '@sigoa/shared';
import { ArrowLeft } from 'lucide-react';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/hooks/use-permission';
import { ApiError } from '@/lib/api-error';
import { useInstrument, useSaveInstrumentCriteria } from '../hooks';
import { getCriterionNoun } from '../lib/format-criteria-count';
import { formatInstrumentMaxScore } from '../lib/format-instrument-max-score';
import { formatInstrumentType, getInstrumentErrorMessage } from '../lib/instrument-error-message';
import { IndicatorMappingPanel } from './indicator-mapping-panel';
import { InstrumentCriteriaEditor } from './instrument-criteria-editor';
import { InstrumentReviewPanel } from './instrument-review-panel';
import { InstrumentSubmitPanel } from './instrument-submit-panel';

export interface InstrumentBuilderPageProps {
  readonly instrumentId: string;
}

export function InstrumentBuilderPage({ instrumentId }: InstrumentBuilderPageProps) {
  const { allowed: canEdit } = usePermission('instrumento.editar', 'OWN');
  const query = useInstrument(instrumentId);
  const instrument = query.data;
  const saveMutation = useSaveInstrumentCriteria(instrumentId, instrument?.courseOfferingId);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const saveInFlightRef = useRef(false);

  if (query.isPending) {
    return <LoadingState message="Cargando instrumento de evaluación…" />;
  }

  if (query.isError || !instrument) {
    const isForbidden = query.error instanceof ApiError && query.error.status === 403;
    const isNotFound = query.error instanceof ApiError && query.error.status === 404;

    return (
      <ErrorState
        title={
          isForbidden
            ? 'Acceso denegado'
            : isNotFound
              ? 'Instrumento no encontrado'
              : 'No se pudo cargar el instrumento'
        }
        message={getInstrumentErrorMessage(
          query.error,
          'Ocurrió un error al consultar el instrumento.',
        )}
        onRetry={isForbidden || isNotFound ? undefined : () => void query.refetch()}
      />
    );
  }

  const isExample = instrument.courseOfferingId === null;
  const isEditableStatus = instrument.status === 'DRAFT' || instrument.status === 'RETURNED';
  const readOnly = !canEdit || isExample || !isEditableStatus;

  const handleSave = async (criteria: SaveInstrumentCriteriaRequestDto['criteria']) => {
    if (saveInFlightRef.current || saveMutation.isPending) {
      return;
    }

    saveInFlightRef.current = true;
    setSaveError(null);
    try {
      await saveMutation.mutateAsync({ instrumentId: instrument.id, criteria });
    } catch (error) {
      const noun = getCriterionNoun(instrument.type);
      setSaveError(
        getInstrumentErrorMessage(
          error,
          `No se pudieron guardar los ${noun.plural} del instrumento.`,
        ),
      );
    } finally {
      saveInFlightRef.current = false;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <PageHeader
          title={instrument.title}
          description={`${formatInstrumentType(instrument.type)} · Versión ${instrument.version}`}
          actions={
            instrument.courseOfferingId ? (
              <Button variant="outline" size="sm" asChild>
                <Link
                  to="/cursos-semestre/$offeringId/instrumentos"
                  params={{ offeringId: instrument.courseOfferingId }}
                >
                  <ArrowLeft className="mr-1.5 size-4" aria-hidden="true" />
                  Volver a instrumentos
                </Link>
              </Button>
            ) : null
          }
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={instrument.status} />
          {isExample ? (
            <span className="text-sm text-muted-foreground">
              Ejemplo institucional de solo lectura ({instrument.exampleCode})
            </span>
          ) : null}
        </div>

        <div className="text-right" aria-live="polite">
          {instrument.maxScore > 0 ? (
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Puntaje máximo
            </p>
          ) : null}
          <p className="text-2xl font-bold" data-testid="instrument-max-score">
            {formatInstrumentMaxScore(instrument.type, instrument.maxScore)}
          </p>
          {hasUnsavedChanges && !readOnly ? (
            <p className="text-xs text-muted-foreground">Se calcula al guardar</p>
          ) : null}
        </div>
      </div>

      {readOnly && !isExample && !isEditableStatus ? (
        <Alert>
          <AlertDescription>
            El instrumento ya no está en borrador ni observado, por lo que no se puede editar.
          </AlertDescription>
        </Alert>
      ) : null}

      <InstrumentReviewPanel instrument={instrument} />

      <InstrumentSubmitPanel
        instrument={instrument}
        hasUnsavedCriteriaChanges={hasUnsavedChanges}
      />

      <InstrumentCriteriaEditor
        instrument={instrument}
        readOnly={readOnly}
        saving={saveMutation.isPending}
        saveError={saveError}
        onSave={handleSave}
        onDirtyChange={setHasUnsavedChanges}
      />

      <IndicatorMappingPanel
        instrument={instrument}
        readOnly={readOnly}
        hasUnsavedCriteriaChanges={hasUnsavedChanges}
      />
    </div>
  );
}
