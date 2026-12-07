import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  registerEnrollmentRequestSchema,
  STUDENT_CODE_MAX,
  STUDENT_DNI_LENGTH,
  STUDENT_EMAIL_MAX,
  STUDENT_FULL_NAME_MAX,
  type RegisterEnrollmentRequest,
} from '@sigoa/shared';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface RegisterEnrollmentFormProps {
  readonly isSubmitting: boolean;
  readonly serverError: string | null;
  readonly onCancel: () => void;
  readonly onSubmit: (payload: RegisterEnrollmentRequest) => Promise<void>;
}

export function RegisterEnrollmentForm({
  isSubmitting,
  serverError,
  onCancel,
  onSubmit,
}: RegisterEnrollmentFormProps) {
  const codeId = useId();
  const fullNameId = useId();
  const dniId = useId();
  const emailId = useId();
  const codeErrorId = useId();
  const fullNameErrorId = useId();
  const dniErrorId = useId();
  const emailErrorId = useId();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<RegisterEnrollmentRequest>({
    resolver: zodResolver(registerEnrollmentRequestSchema),
  });

  const codeField = register('code');

  return (
    <form
      noValidate
      onSubmit={handleSubmit(async (data) => {
        await onSubmit({
          code: data.code.trim().toUpperCase(),
          fullName: data.fullName.trim(),
          dni: data.dni ?? null,
          email: data.email ?? null,
        });
      })}
      className="space-y-4"
    >
      {serverError && (
        <Alert variant="danger">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor={codeId}>Código</Label>
        <Input
          id={codeId}
          type="text"
          maxLength={STUDENT_CODE_MAX}
          placeholder="Ej. TST-0001"
          aria-invalid={errors.code ? 'true' : undefined}
          aria-describedby={errors.code ? codeErrorId : undefined}
          className={errors.code ? 'border-2 border-destructive' : undefined}
          disabled={isSubmitting}
          {...codeField}
          onChange={(event) => {
            void codeField.onChange(event);
            setValue('code', event.target.value.toUpperCase(), { shouldValidate: false });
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
        <Label htmlFor={fullNameId}>Apellidos y nombres</Label>
        <Input
          id={fullNameId}
          type="text"
          maxLength={STUDENT_FULL_NAME_MAX}
          placeholder="Ej. Estudiante 1 Prueba"
          aria-invalid={errors.fullName ? 'true' : undefined}
          aria-describedby={errors.fullName ? fullNameErrorId : undefined}
          className={errors.fullName ? 'border-2 border-destructive' : undefined}
          disabled={isSubmitting}
          {...register('fullName')}
        />
        {errors.fullName && (
          <p
            id={fullNameErrorId}
            role="alert"
            className="flex items-center gap-1.5 text-sm text-destructive"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errors.fullName.message}</span>
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={dniId}>DNI (opcional)</Label>
          <Input
            id={dniId}
            type="text"
            inputMode="numeric"
            maxLength={STUDENT_DNI_LENGTH}
            placeholder="8 dígitos"
            aria-invalid={errors.dni ? 'true' : undefined}
            aria-describedby={errors.dni ? dniErrorId : undefined}
            className={errors.dni ? 'border-2 border-destructive' : undefined}
            disabled={isSubmitting}
            {...register('dni', {
              setValueAs: (value: string) => (value.trim() === '' ? null : value.trim()),
            })}
          />
          {errors.dni && (
            <p
              id={dniErrorId}
              role="alert"
              className="flex items-center gap-1.5 text-sm text-destructive"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errors.dni.message}</span>
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor={emailId}>Correo (opcional)</Label>
          <Input
            id={emailId}
            type="email"
            maxLength={STUDENT_EMAIL_MAX}
            placeholder="correo@ejemplo.test"
            aria-invalid={errors.email ? 'true' : undefined}
            aria-describedby={errors.email ? emailErrorId : undefined}
            className={errors.email ? 'border-2 border-destructive' : undefined}
            disabled={isSubmitting}
            {...register('email', {
              setValueAs: (value: string) => (value.trim() === '' ? null : value.trim()),
            })}
          />
          {errors.email && (
            <p
              id={emailErrorId}
              role="alert"
              className="flex items-center gap-1.5 text-sm text-destructive"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errors.email.message}</span>
            </p>
          )}
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Registrando…' : 'Registrar estudiante'}
        </Button>
      </div>
    </form>
  );
}
