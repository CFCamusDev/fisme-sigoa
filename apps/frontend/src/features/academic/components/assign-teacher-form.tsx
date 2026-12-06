import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  assignTeacherRequestSchema,
  type AssignableTeacherDto,
  type AssignTeacherRequest,
  type CourseOfferingDto,
} from '@sigoa/shared';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface AssignTeacherFormProps {
  readonly offering: CourseOfferingDto;
  readonly teachers: readonly AssignableTeacherDto[];
  readonly isSubmitting: boolean;
  readonly serverError: string | null;
  readonly onCancel: () => void;
  readonly onSubmit: (payload: AssignTeacherRequest) => Promise<void>;
}

export function AssignTeacherForm({
  offering,
  teachers,
  isSubmitting,
  serverError,
  onCancel,
  onSubmit,
}: AssignTeacherFormProps) {
  const teacherFieldId = useId();
  const teacherErrorId = useId();

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<AssignTeacherRequest>({
    resolver: zodResolver(assignTeacherRequestSchema),
    defaultValues: {
      teacherId: offering.teacher?.id ?? '',
    },
  });

  return (
    <form
      noValidate
      onSubmit={handleSubmit(async (data) => {
        await onSubmit(data);
      })}
      className="space-y-4"
    >
      <div className="rounded-md border border-border bg-muted/40 p-3 text-sm">
        <div className="font-medium text-foreground">
          {`${offering.course.code} — ${offering.course.name}`}
        </div>
        <div className="text-muted-foreground">
          {`Semestre ${offering.semester.code} · Grupo ${offering.group}`}
        </div>
      </div>

      {serverError && (
        <Alert variant="danger">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor={teacherFieldId}>Docente</Label>
        <Controller
          control={control}
          name="teacherId"
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={field.onChange}
              disabled={isSubmitting || teachers.length === 0}
            >
              <SelectTrigger
                id={teacherFieldId}
                aria-invalid={errors.teacherId ? 'true' : undefined}
                aria-describedby={errors.teacherId ? teacherErrorId : undefined}
                className={errors.teacherId ? 'border-2 border-destructive' : undefined}
              >
                <SelectValue placeholder="Selecciona un docente activo" />
              </SelectTrigger>
              <SelectContent>
                {teachers.map((teacher) => (
                  <SelectItem key={teacher.id} value={teacher.id}>
                    {teacher.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
        {errors.teacherId && (
          <p id={teacherErrorId} className="flex items-center gap-1.5 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errors.teacherId.message}</span>
          </p>
        )}
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting || teachers.length === 0}>
          {isSubmitting ? 'Guardando…' : 'Guardar asignación'}
        </Button>
      </div>
    </form>
  );
}
