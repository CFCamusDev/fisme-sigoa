import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert } from 'lucide-react';
import {
  ACTION_REPORT_MAX_EVIDENCES,
  registerActionReportRequestSchema,
  type RegisterActionReportRequestDto,
} from '@sigoa/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/api-error';
import { useRegisterActionReport } from '../hooks';
import { ActionEvidenceFields, EMPTY_EVIDENCE } from './action-evidence-fields';

export interface ActionReportFormProps {
  readonly actionId: string;
  readonly onRegistered: () => void;
}

const DEFAULT_VALUES: RegisterActionReportRequestDto = {
  summary: '',
  results: '',
  evidences: [{ ...EMPTY_EVIDENCE }],
};

/** Formulario del informe de una acción En ejecución: resumen, resultados y evidencias (RF-067, CA1). */
export function ActionReportForm({ actionId, onRegistered }: ActionReportFormProps) {
  const uid = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useRegisterActionReport(actionId);

  const form = useForm<RegisterActionReportRequestDto>({
    resolver: zodResolver(registerActionReportRequestSchema),
    defaultValues: DEFAULT_VALUES,
  });
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = form;

  async function onSubmit(values: RegisterActionReportRequestDto) {
    setFormError(null);
    try {
      await mutation.mutateAsync(values);
      reset({ ...DEFAULT_VALUES, evidences: [{ ...EMPTY_EVIDENCE }] });
      onRegistered();
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : 'No se pudo registrar el informe.');
    }
  }

  const summaryId = `${uid}-summary`;
  const resultsId = `${uid}-results`;

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label="Registrar informe"
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Registrar informe</h2>
        <p className="text-sm text-muted-foreground">
          Al registrar el informe con su evidencia, la acción pasa a Implementada. El informe no se
          modifica después.
        </p>
      </div>

      {formError && (
        <Alert variant="danger">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-1.5">
        <Label htmlFor={summaryId}>Resumen de lo realizado</Label>
        <Textarea
          id={summaryId}
          rows={3}
          aria-invalid={!!errors.summary}
          aria-describedby={errors.summary ? `${summaryId}-error` : undefined}
          {...register('summary')}
        />
        {errors.summary && (
          <p id={`${summaryId}-error`} role="alert" className="text-xs text-destructive">
            {errors.summary.message}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={resultsId}>Resultados obtenidos</Label>
        <Textarea
          id={resultsId}
          rows={3}
          aria-invalid={!!errors.results}
          aria-describedby={errors.results ? `${resultsId}-error` : undefined}
          {...register('results')}
        />
        {errors.results && (
          <p id={`${resultsId}-error`} role="alert" className="text-xs text-destructive">
            {errors.results.message}
          </p>
        )}
      </div>

      <ActionEvidenceFields form={form} maxEvidences={ACTION_REPORT_MAX_EVIDENCES} />

      <div className="flex justify-end">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? 'Registrando…' : 'Registrar informe'}
        </Button>
      </div>
    </form>
  );
}
