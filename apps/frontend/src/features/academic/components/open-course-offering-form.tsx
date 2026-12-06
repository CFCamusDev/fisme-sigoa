import { useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const UNASSIGNED_TEACHER_VALUE = '__none__';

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
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<OpenCourseOfferingRequest>({
    resolver: zodResolver(openCourseOfferingRequestSchema),
    defaultValues: {
      courseId: '',
      semesterId,
      group: undefined,
      teacherId: null,
    },
  });

  const groupField = register('group', {
    setValueAs: (value: string) => {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed.toUpperCase() : undefined;
    },
  });

  return (
    <form
      noValidate
      onSubmit={handleSubmit(async (data) => {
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
        <Controller
          control={control}
          name="courseId"
          render={({ field }) => (
            <Select
              value={field.value}
              onValueChange={field.onChange}
              disabled={isSubmitting || !hasCurrentStudyPlan || courses.length === 0}
            >
              <SelectTrigger
                id={courseFieldId}
                aria-invalid={errors.courseId ? 'true' : undefined}
                aria-describedby={errors.courseId ? courseErrorId : undefined}
                className={errors.courseId ? 'border-2 border-destructive' : undefined}
              >
                <SelectValue placeholder="Selecciona un curso del plan vigente" />
              </SelectTrigger>
              <SelectContent>
                {courses.map((course) => (
                  <SelectItem key={course.id} value={course.id}>
                    {`${course.code} — ${course.name} (Ciclo ${course.cycle})`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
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
          disabled={isSubmitting}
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
        <Controller
          control={control}
          name="teacherId"
          render={({ field }) => (
            <Select
              value={field.value ?? UNASSIGNED_TEACHER_VALUE}
              onValueChange={(value) =>
                field.onChange(value === UNASSIGNED_TEACHER_VALUE ? null : value)
              }
              disabled={isSubmitting}
            >
              <SelectTrigger id={teacherFieldId}>
                <SelectValue placeholder="Sin docente por ahora" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED_TEACHER_VALUE}>Sin docente por ahora</SelectItem>
                {teachers.map((teacher) => (
                  <SelectItem key={teacher.id} value={teacher.id}>
                    {teacher.fullName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancelar
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting || !hasCurrentStudyPlan || courses.length === 0}
        >
          {isSubmitting ? 'Abriendo…' : 'Abrir curso'}
        </Button>
      </div>
    </form>
  );
}
