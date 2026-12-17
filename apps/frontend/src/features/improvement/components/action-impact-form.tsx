import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert } from 'lucide-react';
import {
  evaluateActionImpactRequestSchema,
  type EvaluateActionImpactRequestDto,
} from '@sigoa/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api-error';
import { useEvaluateActionImpact } from '../hooks';

export interface ActionImpactFormProps {
  readonly actionId: string;
  readonly onEvaluated: () => void;
}

/** Formulario de la evaluación del impacto de una acción Implementada, a cargo del Comité (RF-067, CA2). */
export function ActionImpactForm({ actionId, onEvaluated }: ActionImpactFormProps) {
  const uid = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useEvaluateActionImpact(actionId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<EvaluateActionImpactRequestDto>({
    resolver: zodResolver(evaluateActionImpactRequestSchema),
    defaultValues: { assessment: '' },
  });

  async function onSubmit(values: EvaluateActionImpactRequestDto) {
    setFormError(null);
    try {
      await mutation.mutateAsync(values);
      reset({ assessment: '' });
      onEvaluated();
    } catch (error) {
      setFormError(
        error instanceof ApiError ? error.message : 'No se pudo registrar la evaluación.',
      );
    }
  }

  const assessmentId = `${uid}-assessment`;

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label="Evaluar impacto"
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Evaluar impacto</h2>
        <p className="text-sm text-muted-foreground">
          Valora el impacto de la acción implementada. Al registrarlo, la acción pasa a Evaluada y
          la evaluación no se modifica después.
        </p>
      </div>

      {formError && (
        <Alert variant="danger">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-1.5">
        <Label htmlFor={assessmentId}>Valoración del impacto</Label>
        <Textarea
          id={assessmentId}
          rows={4}
          aria-invalid={!!errors.assessment}
          aria-describedby={errors.assessment ? `${assessmentId}-error` : undefined}
          {...register('assessment')}
        />
        {errors.assessment && (
          <p id={`${assessmentId}-error`} role="alert" className="text-xs text-destructive">
            {errors.assessment.message}
          </p>
        )}
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Registrando…' : 'Registrar evaluación'}
        </Button>
      </div>
    </form>
  );
}
