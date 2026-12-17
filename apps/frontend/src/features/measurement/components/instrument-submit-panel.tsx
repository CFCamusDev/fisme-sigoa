import { useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import type { InstrumentDto } from '@sigoa/shared';
import { CopyPlus, Send } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/hooks/use-permission';
import { formatDate } from '@/lib/date';
import { useCopyInstrument, useIndicatorMapping, useSubmitInstrument } from '../hooks';
import { getCriterionNoun } from '../lib/format-criteria-count';
import { getInstrumentErrorMessage } from '../lib/instrument-error-message';

export interface InstrumentSubmitPanelProps {
  readonly instrument: InstrumentDto;
  readonly hasUnsavedCriteriaChanges: boolean;
}

export function InstrumentSubmitPanel({
  instrument,
  hasUnsavedCriteriaChanges,
}: InstrumentSubmitPanelProps) {
  const navigate = useNavigate();
  const { allowed: canSubmit } = usePermission('instrumento.enviar', 'OWN');
  const { allowed: canEdit } = usePermission('instrumento.editar', 'OWN');
  const noun = getCriterionNoun(instrument.type);

  const isExample = instrument.courseOfferingId === null;
  const isEditable = instrument.status === 'DRAFT' || instrument.status === 'RETURNED';
  const isClosedVersion = instrument.status === 'APPROVED' || instrument.status === 'OBSOLETE';

  const mappingQuery = useIndicatorMapping(
    !isExample && isEditable && canSubmit ? instrument.id : '',
  );
  const submitMutation = useSubmitInstrument();
  const copyMutation = useCopyInstrument(instrument.courseOfferingId ?? '');

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyInFlightRef = useRef(false);

  if (isExample) {
    return null;
  }

  const isMappingComplete = mappingQuery.data?.complete === true;
  const canTriggerSubmit = isMappingComplete && !hasUnsavedCriteriaChanges;

  const handleSubmit = async () => {
    setSubmitError(null);
    try {
      await submitMutation.mutateAsync({ instrumentId: instrument.id });
    } catch (error) {
      setSubmitError(
        getInstrumentErrorMessage(error, 'No se pudo enviar el instrumento a aprobación.'),
      );
    }
  };

  const handleCreateNewVersion = async () => {
    if (!instrument.courseOfferingId || copyInFlightRef.current || copyMutation.isPending) {
      return;
    }

    copyInFlightRef.current = true;
    setCopyError(null);
    try {
      const copied = await copyMutation.mutateAsync({
        sourceInstrumentId: instrument.id,
        courseOfferingId: instrument.courseOfferingId,
      });
      void navigate({
        to: '/instrumentos/$instrumentId',
        params: { instrumentId: copied.id },
      });
    } catch (error) {
      setCopyError(getInstrumentErrorMessage(error, 'No se pudo crear la nueva versión.'));
    } finally {
      copyInFlightRef.current = false;
    }
  };

  return (
    <div className="space-y-4">
      {instrument.status === 'RETURNED' && instrument.observation ? (
        <Alert>
          <AlertTitle>
            Observación del Comité ({formatDate(instrument.observation.observedAt)})
          </AlertTitle>
          <AlertDescription>{instrument.observation.comment}</AlertDescription>
        </Alert>
      ) : null}

      {instrument.status === 'PENDING_APPROVAL' && canSubmit ? (
        <Alert>
          <AlertDescription>
            En revisión del Comité. No puedes editar el instrumento mientras esté en aprobación.
          </AlertDescription>
        </Alert>
      ) : null}

      {isEditable && canSubmit ? (
        <section
          aria-label="Envío a aprobación"
          className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">Envío a aprobación</h2>
              {hasUnsavedCriteriaChanges ? (
                <p className="text-sm text-muted-foreground">
                  Guarda los cambios pendientes antes de enviar a aprobación.
                </p>
              ) : !isMappingComplete ? (
                <p className="text-sm text-muted-foreground">
                  Completa todos los {noun.plural} e indicadores del AG antes de enviar a
                  aprobación.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  El instrumento está completo y listo para revisión del Comité.
                </p>
              )}
            </div>

            <Button
              type="button"
              disabled={!canTriggerSubmit || submitMutation.isPending}
              onClick={() => void handleSubmit()}
            >
              <Send className="mr-1.5 size-4" aria-hidden="true" />
              {submitMutation.isPending ? 'Enviando…' : 'Enviar a aprobación'}
            </Button>
          </div>

          {submitError ? (
            <Alert variant="danger">
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          ) : null}
        </section>
      ) : null}

      {isClosedVersion && canEdit ? (
        <section
          aria-label="Nueva versión del instrumento"
          className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">Nueva versión</h2>
              <p className="text-sm text-muted-foreground">
                Este instrumento está cerrado. Para realizar cambios, crea una nueva versión en
                borrador.
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              disabled={copyMutation.isPending}
              onClick={() => void handleCreateNewVersion()}
            >
              <CopyPlus className="mr-1.5 size-4" aria-hidden="true" />
              {copyMutation.isPending ? 'Creando versión…' : 'Crear nueva versión'}
            </Button>
          </div>

          {copyError ? (
            <Alert variant="danger">
              <AlertDescription>{copyError}</AlertDescription>
            </Alert>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
