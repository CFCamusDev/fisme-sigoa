import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  SURVEY_CLOSE_REASON_MAX_LENGTH,
  SURVEY_CLOSE_REASON_MIN_LENGTH,
  closeSurveyRequestSchema,
  minLengthMessage,
  type CloseSurveyRequest,
  type SurveyDto,
} from '@sigoa/shared';
import { TriangleAlert } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormDialog } from '@/components/common/form-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { ApiError } from '@/lib/api-error';
import { useCloseSurvey } from '../hooks/use-close-survey';
import { getSurveyErrorMessage } from '../lib/survey-error-message';

export interface CloseSurveyDialogProps {
  readonly sessionId: string;
  readonly survey: SurveyDto | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

function isReasonRequiredError(error: unknown): error is ApiError {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const apiErr = error as Partial<ApiError>;
  return (
    apiErr.status === 409 &&
    Array.isArray(apiErr.details) &&
    apiErr.details.some((detail) => detail.path === 'reason')
  );
}

export function CloseSurveyDialog({
  sessionId,
  survey,
  open,
  onOpenChange,
}: CloseSurveyDialogProps) {
  const closeMutation = useCloseSurvey(sessionId);
  const [needsReason, setNeedsReason] = useState(false);
  const [lowParticipationWarning, setLowParticipationWarning] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<CloseSurveyRequest>({
    resolver: zodResolver(closeSurveyRequestSchema),
    defaultValues: {},
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      reset({});
      setNeedsReason(false);
      setLowParticipationWarning(null);
      closeMutation.reset();
    }
    onOpenChange(nextOpen);
  };

  const onSubmit = async (values: CloseSurveyRequest) => {
    if (!survey) {
      return;
    }

    const trimmedReason = values.reason?.trim();
    if (needsReason && (!trimmedReason || trimmedReason.length < SURVEY_CLOSE_REASON_MIN_LENGTH)) {
      setError('reason', {
        type: 'manual',
        message: minLengthMessage('El motivo de cierre', SURVEY_CLOSE_REASON_MIN_LENGTH),
      });
      return;
    }

    try {
      await closeMutation.mutateAsync({
        surveyId: survey.id,
        data: trimmedReason ? { reason: trimmedReason } : {},
      });
      handleOpenChange(false);
    } catch (error) {
      if (isReasonRequiredError(error)) {
        setNeedsReason(true);
        setLowParticipationWarning(error.message);
      }
    }
  };

  const showDangerAlert = closeMutation.error && !isReasonRequiredError(closeMutation.error);

  return (
    <FormDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Cerrar encuesta"
      description="Al cerrar la encuesta, se revocarán los enlaces pendientes y se calcularán los resultados finales."
      busy={closeMutation.isPending}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {showDangerAlert && (
          <Alert variant="danger">
            <AlertDescription>{getSurveyErrorMessage(closeMutation.error)}</AlertDescription>
          </Alert>
        )}

        {lowParticipationWarning && (
          <Alert variant="warning">
            <TriangleAlert className="size-4" aria-hidden="true" />
            <AlertDescription>{lowParticipationWarning}</AlertDescription>
          </Alert>
        )}

        {survey && !needsReason && (
          <p className="text-foreground text-sm">
            ¿Deseas cerrar la encuesta <span className="font-semibold">{survey.title}</span>?
          </p>
        )}

        {needsReason && (
          <div className="space-y-2">
            <Label htmlFor="close-survey-reason">Motivo de cierre</Label>
            <Textarea
              id="close-survey-reason"
              rows={3}
              maxLength={SURVEY_CLOSE_REASON_MAX_LENGTH}
              placeholder="Explica por qué se cierra sin alcanzar la participación mínima"
              {...register('reason')}
            />
            {errors.reason && (
              <p role="alert" className="text-danger text-sm">
                {errors.reason.message}
              </p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={closeMutation.isPending}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={closeMutation.isPending}>
            {closeMutation.isPending ? 'Cerrando…' : 'Cerrar encuesta'}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}
