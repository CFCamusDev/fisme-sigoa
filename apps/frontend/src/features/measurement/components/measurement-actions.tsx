import { useState } from 'react';
import {
  MEASUREMENT_RETURN_OBSERVATIONS_MAX_LENGTH,
  type CourseMeasurementSummaryDto,
} from '@sigoa/shared';
import { CheckCheck, SendHorizontal, Undo2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/hooks/use-permission';
import { ApiError } from '@/lib/api-error';
import { formatDate } from '@/lib/date';
import { useReturnMeasurement, useReviewMeasurement, useSubmitMeasurement } from '../hooks';
import { getMeasurementErrorMessage } from '../lib/measurement-error-message';

export interface MeasurementActionsProps {
  readonly measurement: CourseMeasurementSummaryDto;
}

type OpenDialog = 'submit' | 'return' | 'review' | null;

function readMissingMessages(error: unknown): readonly string[] {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) {
    return [];
  }

  return error.details
    .map((detail: unknown) =>
      typeof detail === 'object' && detail !== null && 'message' in detail
        ? String((detail as { message: unknown }).message)
        : '',
    )
    .filter((message) => message.length > 0);
}

export function MeasurementActions({ measurement }: MeasurementActionsProps) {
  const { allowed: canSubmit } = usePermission('medicion.enviar', 'OWN');
  const { allowed: canReview } = usePermission('medicion.revisar', 'GLOBAL');
  const { allowed: canReturn } = usePermission('medicion.devolver', 'GLOBAL');
  const submitMutation = useSubmitMeasurement();
  const returnMutation = useReturnMeasurement();
  const reviewMutation = useReviewMeasurement();
  const [openDialog, setOpenDialog] = useState<OpenDialog>(null);
  const [missing, setMissing] = useState<readonly string[]>([]);

  const { id, status } = measurement;
  const isInProgress = status === 'IN_PROGRESS';
  const isSent = status === 'SENT';
  const showSubmit = isInProgress && canSubmit;
  const showReview = isSent && canReview;
  const showReturn = isSent && canReturn;

  function closeDialog(open: boolean) {
    if (!open) {
      setOpenDialog(null);
    }
  }

  async function handleSubmit() {
    try {
      await submitMutation.mutateAsync({ measurementId: id });
      setMissing([]);
      setOpenDialog(null);
    } catch (error) {
      setMissing(readMissingMessages(error));
    }
  }

  async function handleReturn(observations?: string) {
    try {
      await returnMutation.mutateAsync({ measurementId: id, observations: observations ?? '' });
      setOpenDialog(null);
    } catch {
      // El error se muestra dentro del diálogo
    }
  }

  async function handleReview() {
    try {
      await reviewMutation.mutateAsync({ measurementId: id });
      setOpenDialog(null);
    } catch {
      // El error se muestra dentro del diálogo
    }
  }

  return (
    <div className="space-y-4">
      {isInProgress && measurement.observations ? (
        <Alert variant="warning" role="status">
          <AlertTitle>Medición devuelta con observaciones</AlertTitle>
          <AlertDescription>{measurement.observations}</AlertDescription>
        </Alert>
      ) : null}

      {isSent ? (
        <Alert variant="default" role="status">
          <AlertTitle>Medición enviada a revisión</AlertTitle>
          <AlertDescription>
            {measurement.submittedAt
              ? `Enviada el ${formatDate(measurement.submittedAt)}. El registro está en solo lectura.`
              : 'El registro está en solo lectura.'}
          </AlertDescription>
        </Alert>
      ) : null}

      {status === 'REVIEWED' ? (
        <Alert variant="success" role="status">
          <AlertTitle>Medición revisada</AlertTitle>
          <AlertDescription>
            {measurement.reviewedAt
              ? `Revisada el ${formatDate(measurement.reviewedAt)}. El registro está cerrado.`
              : 'El registro está cerrado.'}
          </AlertDescription>
        </Alert>
      ) : null}

      {missing.length > 0 ? (
        <Alert variant="danger" role="alert">
          <AlertTitle>No se puede enviar: hay estudiantes sin completar</AlertTitle>
          <AlertDescription>
            <ul className="list-disc space-y-0.5 pl-5">
              {missing.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {showSubmit || showReview || showReturn ? (
        <div className="flex flex-wrap gap-2">
          {showSubmit ? (
            <Button
              type="button"
              disabled={submitMutation.isPending}
              onClick={() => {
                submitMutation.reset();
                setOpenDialog('submit');
              }}
            >
              <SendHorizontal className="mr-1.5 size-4" aria-hidden="true" />
              Enviar a revisión
            </Button>
          ) : null}
          {showReturn ? (
            <Button
              type="button"
              variant="outline"
              disabled={returnMutation.isPending}
              onClick={() => {
                returnMutation.reset();
                setOpenDialog('return');
              }}
            >
              <Undo2 className="mr-1.5 size-4" aria-hidden="true" />
              Devolver con observaciones
            </Button>
          ) : null}
          {showReview ? (
            <Button
              type="button"
              disabled={reviewMutation.isPending}
              onClick={() => {
                reviewMutation.reset();
                setOpenDialog('review');
              }}
            >
              <CheckCheck className="mr-1.5 size-4" aria-hidden="true" />
              Marcar como revisada
            </Button>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={openDialog === 'submit'}
        onOpenChange={closeDialog}
        title="Enviar medición a revisión"
        description="Al enviar, el registro quedará en solo lectura hasta que el Comité lo revise o lo devuelva."
        confirmLabel="Enviar a revisión"
        pendingLabel="Enviando…"
        isPending={submitMutation.isPending}
        error={
          submitMutation.isError
            ? getMeasurementErrorMessage(
                submitMutation.error,
                'No se pudo enviar la medición a revisión.',
              )
            : null
        }
        onConfirm={handleSubmit}
      />

      <ConfirmDialog
        open={openDialog === 'return'}
        onOpenChange={closeDialog}
        title="Devolver medición con observaciones"
        description="El docente podrá corregir el registro y volver a enviarlo."
        confirmLabel="Devolver"
        pendingLabel="Devolviendo…"
        isPending={returnMutation.isPending}
        error={
          returnMutation.isError
            ? getMeasurementErrorMessage(returnMutation.error, 'No se pudo devolver la medición.')
            : null
        }
        reason={{
          label: 'Observaciones',
          minLength: 1,
          maxLength: MEASUREMENT_RETURN_OBSERVATIONS_MAX_LENGTH,
          placeholder: 'Describe qué debe corregir el docente…',
        }}
        onConfirm={handleReturn}
      />

      <ConfirmDialog
        open={openDialog === 'review'}
        onOpenChange={closeDialog}
        title="Marcar medición como revisada"
        description="Se guardarán los parámetros vigentes del semestre como evidencia y el registro quedará cerrado."
        confirmLabel="Marcar como revisada"
        pendingLabel="Guardando…"
        isPending={reviewMutation.isPending}
        error={
          reviewMutation.isError
            ? getMeasurementErrorMessage(
                reviewMutation.error,
                'No se pudo marcar la medición como revisada.',
              )
            : null
        }
        onConfirm={handleReview}
      />
    </div>
  );
}
