import { useId } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  registerStudyPlanRequestSchema,
  type RegisterStudyPlanInput,
  type RegisterStudyPlanRequest,
} from '@sigoa/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface StudyPlanFormProps {
  readonly isSubmitting: boolean;
  readonly serverError: string | null;
  readonly onCancel: () => void;
  readonly onSubmit: (payload: RegisterStudyPlanRequest) => Promise<void>;
}

export function StudyPlanForm({
  isSubmitting,
  serverError,
  onCancel,
  onSubmit,
}: StudyPlanFormProps) {
  const curriculumId = useId();
  const versionId = useId();
  const makeCurrentId = useId();
  const curriculumErrorId = useId();
  const versionErrorId = useId();

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterStudyPlanInput, unknown, RegisterStudyPlanRequest>({
    resolver: zodResolver(registerStudyPlanRequestSchema),
    defaultValues: {
      makeCurrent: true,
    },
  });

  const makeCurrent = useWatch({ control, name: 'makeCurrent' }) ?? true;

  return (
    <form
      noValidate
      onSubmit={handleSubmit(async (data) => {
        await onSubmit(data);
      })}
      className="space-y-4"
    >
      {serverError && (
        <Alert variant="destructive">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor={curriculumId}>Número de currículo</Label>
        <Input
          id={curriculumId}
          type="number"
          inputMode="numeric"
          min={1}
          max={999}
          step={1}
          placeholder="Ej. 4"
          aria-invalid={errors.curriculumNumber ? 'true' : undefined}
          aria-describedby={errors.curriculumNumber ? curriculumErrorId : undefined}
          disabled={isSubmitting}
          {...register('curriculumNumber', {
            setValueAs: (value: string) => (value === '' ? undefined : Number(value)),
          })}
        />
        {errors.curriculumNumber && (
          <p id={curriculumErrorId} role="alert" className="text-sm text-destructive">
            {errors.curriculumNumber.message}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor={versionId}>Versión</Label>
        <Input
          id={versionId}
          type="number"
          inputMode="numeric"
          min={1}
          max={99}
          step={1}
          placeholder="Ej. 1"
          aria-invalid={errors.version ? 'true' : undefined}
          aria-describedby={errors.version ? versionErrorId : undefined}
          disabled={isSubmitting}
          {...register('version', {
            setValueAs: (value: string) => (value === '' ? undefined : Number(value)),
          })}
        />
        {errors.version && (
          <p id={versionErrorId} role="alert" className="text-sm text-destructive">
            {errors.version.message}
          </p>
        )}
      </div>

      <div className="flex items-start gap-2 pt-1">
        <input
          id={makeCurrentId}
          type="checkbox"
          disabled={isSubmitting}
          className="mt-1 h-4 w-4 rounded border-border accent-primary"
          {...register('makeCurrent')}
        />
        <div className="space-y-1">
          <Label htmlFor={makeCurrentId} className="cursor-pointer font-medium">
            Marcar como plan vigente
          </Label>
          {makeCurrent && (
            <p className="text-xs text-muted-foreground">
              El plan vigente actual pasará a histórico.
            </p>
          )}
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Registrando…' : 'Registrar plan'}
        </Button>
      </div>
    </form>
  );
}
