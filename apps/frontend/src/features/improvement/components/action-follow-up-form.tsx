import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert } from 'lucide-react';
import {
  ACTION_FOLLOW_UP_MAX_EVIDENCES,
  registerActionFollowUpRequestSchema,
  type RegisterActionFollowUpRequestDto,
} from '@sigoa/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api-error';
import { useRegisterActionFollowUp } from '../hooks';
import { ActionEvidenceFields, EMPTY_EVIDENCE } from './action-evidence-fields';

export interface ActionFollowUpFormProps {
  readonly actionId: string;
  readonly onRegistered: () => void;
}

/** Formulario de seguimiento de una acción En ejecución: avance, comentario y evidencias (RF-066, CA2). */
export function ActionFollowUpForm({ actionId, onRegistered }: ActionFollowUpFormProps) {
  const uid = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useRegisterActionFollowUp(actionId);

  const form = useForm<RegisterActionFollowUpRequestDto>({
    resolver: zodResolver(registerActionFollowUpRequestSchema),
    defaultValues: { progressPercent: 0, comment: '', evidences: [{ ...EMPTY_EVIDENCE }] },
  });
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = form;

  async function onSubmit(values: RegisterActionFollowUpRequestDto) {
    setFormError(null);
    try {
      await mutation.mutateAsync(values);
      reset({ progressPercent: 0, comment: '', evidences: [{ ...EMPTY_EVIDENCE }] });
      onRegistered();
    } catch (error) {
      setFormError(
        error instanceof ApiError ? error.message : 'No se pudo registrar el seguimiento.',
      );
    }
  }

  const progressId = `${uid}-progress`;
  const commentId = `${uid}-comment`;

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label="Registrar seguimiento"
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Registrar seguimiento</h2>
        <p className="text-sm text-muted-foreground">
          Informa el avance de la acción y adjunta los enlaces https de tus evidencias. Un
          seguimiento registrado no se modifica.
        </p>
      </div>

      {formError && (
        <Alert variant="danger">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <div className="max-w-xs space-y-1.5">
        <Label htmlFor={progressId}>Avance (%)</Label>
        <Input
          id={progressId}
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          step={1}
          aria-invalid={!!errors.progressPercent}
          aria-describedby={errors.progressPercent ? `${progressId}-error` : undefined}
          {...register('progressPercent', { valueAsNumber: true })}
        />
        {errors.progressPercent && (
          <p id={`${progressId}-error`} role="alert" className="text-xs text-destructive">
            {errors.progressPercent.message}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={commentId}>Comentario</Label>
        <Textarea
          id={commentId}
          rows={3}
          aria-invalid={!!errors.comment}
          aria-describedby={errors.comment ? `${commentId}-error` : undefined}
          {...register('comment')}
        />
        {errors.comment && (
          <p id={`${commentId}-error`} role="alert" className="text-xs text-destructive">
            {errors.comment.message}
          </p>
        )}
      </div>

      <ActionEvidenceFields form={form} maxEvidences={ACTION_FOLLOW_UP_MAX_EVIDENCES} />

      <div className="flex justify-end">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Registrando…' : 'Registrar seguimiento'}
        </Button>
      </div>
    </form>
  );
}
