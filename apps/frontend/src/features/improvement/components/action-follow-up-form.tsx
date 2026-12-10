import { useId, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert, Plus, Trash2 } from 'lucide-react';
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

export interface ActionFollowUpFormProps {
  readonly actionId: string;
  readonly onRegistered: () => void;
}

const EMPTY_EVIDENCE = { url: '', description: '' } as const;

/** Formulario de seguimiento de una acción En ejecución: avance, comentario y evidencias (RF-066, CA2). */
export function ActionFollowUpForm({ actionId, onRegistered }: ActionFollowUpFormProps) {
  const uid = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useRegisterActionFollowUp(actionId);

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<RegisterActionFollowUpRequestDto>({
    resolver: zodResolver(registerActionFollowUpRequestSchema),
    defaultValues: { progressPercent: 0, comment: '', evidences: [{ ...EMPTY_EVIDENCE }] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'evidences' });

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
  const evidencesError = errors.evidences?.root?.message ?? errors.evidences?.message;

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

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-foreground">Evidencias</legend>
        {fields.map((field, index) => {
          const urlId = `${uid}-url-${field.id}`;
          const descriptionId = `${uid}-description-${field.id}`;
          const itemErrors = errors.evidences?.[index];
          return (
            <div key={field.id} className="grid gap-3 sm:grid-cols-[2fr_2fr_auto] sm:items-start">
              <div className="space-y-1.5">
                <Label htmlFor={urlId}>Enlace https de la evidencia {index + 1}</Label>
                <Input
                  id={urlId}
                  type="url"
                  placeholder="https://"
                  aria-invalid={!!itemErrors?.url}
                  aria-describedby={itemErrors?.url ? `${urlId}-error` : undefined}
                  {...register(`evidences.${index}.url`)}
                />
                {itemErrors?.url && (
                  <p id={`${urlId}-error`} role="alert" className="text-xs text-destructive">
                    {itemErrors.url.message}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={descriptionId}>Descripción de la evidencia {index + 1}</Label>
                <Input
                  id={descriptionId}
                  aria-invalid={!!itemErrors?.description}
                  aria-describedby={itemErrors?.description ? `${descriptionId}-error` : undefined}
                  {...register(`evidences.${index}.description`)}
                />
                {itemErrors?.description && (
                  <p
                    id={`${descriptionId}-error`}
                    role="alert"
                    className="text-xs text-destructive"
                  >
                    {itemErrors.description.message}
                  </p>
                )}
              </div>
              {fields.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="sm:mt-6"
                  onClick={() => remove(index)}
                  aria-label={`Quitar evidencia ${index + 1}`}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  Quitar
                </Button>
              )}
            </div>
          );
        })}
        {evidencesError && (
          <p role="alert" className="text-xs text-destructive">
            {evidencesError}
          </p>
        )}
        {fields.length < ACTION_FOLLOW_UP_MAX_EVIDENCES && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => append({ ...EMPTY_EVIDENCE })}
          >
            <Plus className="size-4" aria-hidden="true" />
            Agregar evidencia
          </Button>
        )}
      </fieldset>

      <div className="flex justify-end">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Registrando…' : 'Registrar seguimiento'}
        </Button>
      </div>
    </form>
  );
}
