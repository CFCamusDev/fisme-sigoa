import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  COURSE_OFFERING_GROUP_MAX,
  openCourseOfferingRequestSchema,
  type AssignableTeacherDto,
  type CourseDto,
  type OpenCourseOfferingRequest,
} from '@sigoa/shared';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';

export interface OpenCourseOfferingFormProps {
  readonly semesterId: string;
  readonly courses: readonly CourseDto[];
  readonly coursesTotal: number;
  readonly hasCurrentStudyPlan: boolean;
  readonly teachers: readonly AssignableTeacherDto[];
  readonly isSubmitting: boolean;
  readonly serverError: string | null;
  readonly onCancel: () => void;
  readonly onSubmit: (payload: OpenCourseOfferingRequest) => Promise<void>;
}

export function OpenCourseOfferingForm({
  semesterId,
  courses,
  coursesTotal,
  hasCurrentStudyPlan,
  teachers,
  isSubmitting,
  serverError,
  onCancel,
  onSubmit,
}: OpenCourseOfferingFormProps) {
  const courseFieldId = useId();
  const groupFieldId = useId();
  const teacherFieldId = useId();
  const courseErrorId = useId();
  const groupErrorId = useId();
  const groupHelpId = useId();

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting: formSubmitting },
  } = useForm<OpenCourseOfferingRequest>({
    resolver: zodResolver(openCourseOfferingRequestSchema),
    defaultValues: {
      courseId: '',
      semesterId,
      group: undefined,
      teacherId: null,
    },
  });

  const busy = isSubmitting || formSubmitting;

  const groupField = register('group', {
    setValueAs: (value: unknown) => {
      if (typeof value !== 'string') return undefined;
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed.toUpperCase() : undefined;
    },
  });

  return (
    <form
      noValidate
      onSubmit={handleSubmit(async (data) => {
        if (busy) return;
        await onSubmit({
          courseId: data.courseId,
          semesterId,
          ...(data.group ? { group: data.group.trim().toUpperCase() } : {}),
          teacherId: data.teacherId ?? null,
        });
      })}
      className="space-y-4"
    >
      {serverError && (
        <Alert variant="danger">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      {!hasCurrentStudyPlan && (
        <Alert variant="warning">
          <AlertDescription>Primero marca un plan de estudios como vigente.</AlertDescription>
        </Alert>
      )}

      {hasCurrentStudyPlan && coursesTotal > courses.length && (
        <Alert variant="warning">
          <AlertDescription>
            {`El plan vigente tiene ${coursesTotal} cursos; se muestran los primeros ${courses.length}.`}
          </AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor={courseFieldId}>Curso</Label>
        <Select
          id={courseFieldId}
          aria-invalid={errors.courseId ? 'true' : undefined}
          aria-describedby={errors.courseId ? courseErrorId : undefined}
          className={errors.courseId ? 'border-2 border-destructive' : undefined}
          disabled={busy || !hasCurrentStudyPlan || courses.length === 0}
          {...register('courseId')}
        >
          <option value="">Selecciona un curso del plan vigente</option>
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {`${course.code} — ${course.name} (Ciclo ${course.cycle})`}
            </option>
          ))}
        </Select>
        {errors.courseId && (
          <p id={courseErrorId} className="flex items-center gap-1.5 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errors.courseId.message}</span>
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor={groupFieldId}>Grupo (opcional)</Label>
        <Input
          id={groupFieldId}
          type="text"
          maxLength={COURSE_OFFERING_GROUP_MAX}
          placeholder="Ej. A"
          aria-invalid={errors.group ? 'true' : undefined}
          aria-describedby={errors.group ? `${groupHelpId} ${groupErrorId}` : groupHelpId}
          className={errors.group ? 'border-2 border-destructive' : undefined}
          disabled={busy}
          {...groupField}
          onChange={(event) => {
            groupField.onChange(event);
            const upper = event.target.value.toUpperCase();
            if (upper !== event.target.value) {
              setValue('group', upper || undefined, { shouldValidate: false });
            }
          }}
        />
        <p id={groupHelpId} className="text-xs text-muted-foreground">
          Si lo dejas vacío se usará A.
        </p>
        {errors.group && (
          <p id={groupErrorId} className="flex items-center gap-1.5 text-sm text-destructive">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errors.group.message}</span>
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor={teacherFieldId}>Docente (opcional)</Label>
        <Select
          id={teacherFieldId}
          disabled={busy}
          {...register('teacherId', {
            setValueAs: (value: unknown) =>
              typeof value === 'string' && value.trim().length > 0 ? value : null,
          })}
        >
          <option value="">Sin docente por ahora</option>
          {teachers.map((teacher) => (
            <option key={teacher.id} value={teacher.id}>
              {teacher.fullName}
            </option>
          ))}
        </Select>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" disabled={busy || !hasCurrentStudyPlan || courses.length === 0}>
          {busy ? 'Abriendo…' : 'Abrir curso'}
        </Button>
      </div>
    </form>
  );
}
