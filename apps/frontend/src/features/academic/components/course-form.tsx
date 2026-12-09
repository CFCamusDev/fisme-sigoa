import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  COURSE_CODE_MAX,
  COURSE_CREDITS_MAX,
  COURSE_CYCLE_MAX,
  COURSE_NAME_MAX,
  registerCourseRequestSchema,
  type RegisterCourseRequest,
} from '@sigoa/shared';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface CourseFormProps {
  readonly isSubmitting: boolean;
  readonly serverError: string | null;
  readonly onCancel: () => void;
  readonly onSubmit: (payload: RegisterCourseRequest) => Promise<void>;
}

export function CourseForm({ isSubmitting, serverError, onCancel, onSubmit }: CourseFormProps) {
  const cycleId = useId();
  const codeId = useId();
  const nameId = useId();
  const creditsId = useId();
  const cycleErrorId = useId();
  const codeErrorId = useId();
  const nameErrorId = useId();
  const creditsErrorId = useId();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<RegisterCourseRequest>({
    resolver: zodResolver(registerCourseRequestSchema),
  });

  const codeField = register('code');

  return (
    <form
      noValidate
      onSubmit={handleSubmit(async (data) => {
        await onSubmit({
          ...data,
          code: data.code.trim().toUpperCase(),
          name: data.name.trim(),
        });
      })}
      className="space-y-4"
    >
      {serverError && (
        <Alert variant="danger">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={cycleId}>Ciclo</Label>
          <Input
            id={cycleId}
            type="number"
            inputMode="numeric"
            min={1}
            max={COURSE_CYCLE_MAX}
            step={1}
            placeholder="Ej. 1"
            aria-invalid={errors.cycle ? 'true' : undefined}
            aria-describedby={errors.cycle ? cycleErrorId : undefined}
            className={errors.cycle ? 'border-2 border-destructive' : undefined}
            disabled={isSubmitting}
            {...register('cycle', {
              setValueAs: (value: string) => (value === '' ? undefined : Number(value)),
            })}
          />
          {errors.cycle && (
            <p
              id={cycleErrorId}
              role="alert"
              className="flex items-center gap-1.5 text-sm text-destructive"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errors.cycle.message}</span>
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor={creditsId}>Créditos</Label>
          <Input
            id={creditsId}
            type="number"
            inputMode="numeric"
            min={1}
            max={COURSE_CREDITS_MAX}
            step={1}
            placeholder="Ej. 4"
            aria-invalid={errors.credits ? 'true' : undefined}
            aria-describedby={errors.credits ? creditsErrorId : undefined}
            className={errors.credits ? 'border-2 border-destructive' : undefined}
            disabled={isSubmitting}
            {...register('credits', {
              setValueAs: (value: string) => (value === '' ? undefined : Number(value)),
            })}
          />
          {errors.credits && (
            <p
              id={creditsErrorId}
              role="alert"
              className="flex items-center gap-1.5 text-sm text-destructive"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errors.credits.message}</span>
            </p>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={codeId}>Código</Label>
        <Input
          id={codeId}
          type="text"
          maxLength={COURSE_CODE_MAX}
          placeholder="Ej. SI-101"
          aria-invalid={errors.code ? 'true' : undefined}
          aria-describedby={errors.code ? codeErrorId : undefined}
          className={errors.code ? 'border-2 border-destructive uppercase' : 'uppercase'}
          disabled={isSubmitting}
          {...codeField}
          onChange={(event) => {
            const upper = event.target.value.toUpperCase();
            setValue('code', upper, { shouldValidate: errors.code !== undefined });
          }}
        />
        {errors.code && (
          <p
            id={codeErrorId}
            role="alert"
            className="flex items-center gap-1.5 text-sm text-destructive"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errors.code.message}</span>
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor={nameId}>Nombre del curso</Label>
        <Input
          id={nameId}
          type="text"
          maxLength={COURSE_NAME_MAX}
          placeholder="Ej. Algoritmos y Estructura de Datos"
          aria-invalid={errors.name ? 'true' : undefined}
          aria-describedby={errors.name ? nameErrorId : undefined}
          className={errors.name ? 'border-2 border-destructive' : undefined}
          disabled={isSubmitting}
          {...register('name')}
        />
        {errors.name && (
          <p
            id={nameErrorId}
            role="alert"
            className="flex items-center gap-1.5 text-sm text-destructive"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errors.name.message}</span>
          </p>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Guardando…' : 'Guardar curso'}
        </Button>
      </div>
    </form>
  );
}
