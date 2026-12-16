import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from '@tanstack/react-router';
import { CircleAlert } from 'lucide-react';
import {
  submitImprovementPlanRequestSchema,
  type ImprovementPlanDto,
  type SubmitImprovementPlanRequestDto,
} from '@sigoa/shared';
import { Can } from '@/components/common/can';
import { BlockedHint } from '@/components/common/blocked-hint';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { ApiError } from '@/lib/api-error';
import { formatDate } from '@/lib/date';
import { cn } from '@/lib/utils';
import { useRegisteredPlanResolutions, useSubmitImprovementPlanForApproval } from '../hooks';

export interface SubmitImprovementPlanFormProps {
  readonly planId: string;
  readonly onSubmitted: (plan: ImprovementPlanDto) => void;
}

export function SubmitImprovementPlanForm({ planId, onSubmitted }: SubmitImprovementPlanFormProps) {
  const uid = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const resolutionsQuery = useRegisteredPlanResolutions();
  const submitMutation = useSubmitImprovementPlanForApproval(planId);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SubmitImprovementPlanRequestDto>({
    resolver: zodResolver(submitImprovementPlanRequestSchema),
    defaultValues: {
      resolutionId: '',
    },
  });

  async function onSubmit(values: SubmitImprovementPlanRequestDto) {
    setFormError(null);
    try {
      const updated = await submitMutation.mutateAsync(values);
      onSubmitted(updated);
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError('No se pudo enviar el plan a aprobación.');
      }
    }
  }

  const resolutions = resolutionsQuery.data?.items ?? [];
  const resolutionFieldId = `${uid}-resolution`;
  const hasNoResolutions =
    !resolutionsQuery.isLoading && !resolutionsQuery.isError && resolutions.length === 0;

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label="Enviar plan a aprobación"
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Enviar a aprobación</h2>
        <p className="text-sm text-muted-foreground">
          Vincula la resolución de Plan de mejora Registrada para enviarlo a aprobación del Decano.
        </p>
      </div>

      {formError && (
        <Alert variant="danger">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      {resolutionsQuery.isError && (
        <Alert variant="danger">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>
            No se pudieron consultar las resoluciones registradas.
          </AlertDescription>
        </Alert>
      )}

      {hasNoResolutions && (
        <BlockedHint
          reason="Aún no hay una resolución de Plan de mejora en estado Registrada para vincular."
          action={{
            to: '/resoluciones',
            label: 'Regístrala en Resoluciones',
            permission: 'resolucion.registrar',
          }}
          askTo="al Presidente del Comité"
        />
      )}

      <div className="max-w-md space-y-1.5">
        <Label htmlFor={resolutionFieldId}>Resolución de Plan de mejora</Label>
        <Select
          id={resolutionFieldId}
          disabled={resolutionsQuery.isLoading || resolutions.length === 0}
          aria-invalid={!!errors.resolutionId}
          aria-describedby={errors.resolutionId ? `${resolutionFieldId}-error` : undefined}
          className={cn(errors.resolutionId && 'border-destructive focus-visible:ring-destructive')}
          {...register('resolutionId')}
        >
          <option value="">
            {resolutionsQuery.isLoading
              ? 'Cargando resoluciones…'
              : 'Selecciona una resolución registrada'}
          </option>
          {resolutions.map((resolution) => (
            <option key={resolution.id} value={resolution.id}>
              {resolution.number} ({formatDate(resolution.issuedOn)})
            </option>
          ))}
        </Select>
        {errors.resolutionId && (
          <p id={`${resolutionFieldId}-error`} role="alert" className="text-xs text-destructive">
            {errors.resolutionId.message}
          </p>
        )}
        {!resolutionsQuery.isLoading && !resolutionsQuery.isError && resolutions.length === 0 && (
          <p className="text-xs text-muted-foreground">
            No hay resoluciones de Plan de mejora en estado Registrada.{' '}
            <Can permission="resolucion.registrar" scope="GLOBAL">
              <Link to="/resoluciones" className="font-medium text-primary underline">
                Registrar resolución
              </Link>
            </Can>
          </p>
        )}
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={submitMutation.isPending || resolutions.length === 0}>
          {submitMutation.isPending ? 'Enviando…' : 'Enviar a aprobación'}
        </Button>
      </div>
    </form>
  );
}
