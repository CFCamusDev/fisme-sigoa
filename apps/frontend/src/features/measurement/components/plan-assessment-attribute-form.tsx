import { useEffect, useRef } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2 } from 'lucide-react';
import {
  savePlanAssessmentItemsRequestSchema,
  type MeasurementTypeDto,
  type PlanAssessmentViewDto,
  type SavePlanAssessmentItemsRequest,
} from '@sigoa/shared';
import { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const rowFormSchema = z.object({
  included: z.boolean(),
  focus: z.string(),
  weight: z.string(),
  method: z.string(),
  courseIds: z.array(z.string()),
  evidence: z.string(),
  responsible: z.string(),
  frequency: z.string(),
  target: z.string(),
});

const attributeFormSchema = z.object({
  direct: rowFormSchema,
  indirect: rowFormSchema,
});

type RowFormValues = z.infer<typeof rowFormSchema>;
type AttributeFormValues = z.infer<typeof attributeFormSchema>;

export interface PlanAssessmentAttributeFormProps {
  readonly attributeId: string;
  readonly attributeCode: string;
  readonly defaults: PlanAssessmentViewDto['defaults'];
  readonly items: PlanAssessmentViewDto['items'];
  readonly alignedCourses: PlanAssessmentViewDto['alignedCourses'];
  readonly readOnly: boolean;
  readonly isSaving: boolean;
  readonly isSaved?: boolean;
  readonly submitError: string | null;
  readonly onDirtyChange?: (isDirty: boolean) => void;
  readonly onSave: (payload: SavePlanAssessmentItemsRequest) => Promise<void>;
}

function buildRowDefaults(
  measurementType: MeasurementTypeDto,
  existing: PlanAssessmentViewDto['items'][number] | undefined,
  defaults: PlanAssessmentViewDto['defaults'],
): RowFormValues {
  if (existing) {
    return {
      included: true,
      focus: existing.focus,
      weight: String(existing.weight),
      method: existing.method,
      courseIds: existing.courses.map((course) => course.id),
      evidence: existing.evidence,
      responsible: existing.responsible,
      frequency: existing.frequency,
      target: String(existing.target),
    };
  }

  return {
    included: false,
    focus: '',
    weight: String(measurementType === 'DIRECT' ? defaults.directWeight : defaults.indirectWeight),
    method: '',
    courseIds: [],
    evidence: '',
    responsible: '',
    frequency: '',
    target: String(defaults.target),
  };
}

function toPayload(
  attributeId: string,
  values: AttributeFormValues,
): SavePlanAssessmentItemsRequest {
  const items: SavePlanAssessmentItemsRequest['items'] = [];

  if (values.direct.included) {
    items.push({
      measurementType: 'DIRECT',
      focus: values.direct.focus.trim(),
      weight: values.direct.weight.trim() === '' ? null : Number(values.direct.weight),
      method: values.direct.method.trim(),
      courseIds: values.direct.courseIds,
      evidence: values.direct.evidence.trim(),
      responsible: values.direct.responsible.trim(),
      frequency: values.direct.frequency.trim(),
      target: values.direct.target.trim() === '' ? null : Number(values.direct.target),
    });
  }

  if (values.indirect.included) {
    items.push({
      measurementType: 'INDIRECT',
      focus: values.indirect.focus.trim(),
      weight: values.indirect.weight.trim() === '' ? null : Number(values.indirect.weight),
      method: values.indirect.method.trim(),
      courseIds: [],
      evidence: values.indirect.evidence.trim(),
      responsible: values.indirect.responsible.trim(),
      frequency: values.indirect.frequency.trim(),
      target: values.indirect.target.trim() === '' ? null : Number(values.indirect.target),
    });
  }

  return { attributeId, items };
}

export function PlanAssessmentAttributeForm({
  attributeId,
  attributeCode,
  defaults,
  items,
  alignedCourses,
  readOnly,
  isSaving,
  isSaved = false,
  submitError,
  onDirtyChange,
  onSave,
}: PlanAssessmentAttributeFormProps) {
  const existingDirect = items.find(
    (item) => item.attributeId === attributeId && item.measurementType === 'DIRECT',
  );
  const existingIndirect = items.find(
    (item) => item.attributeId === attributeId && item.measurementType === 'INDIRECT',
  );
  const coursesForAttribute = alignedCourses.filter((course) => course.attributeId === attributeId);

  const form = useForm<AttributeFormValues>({
    resolver: zodResolver(attributeFormSchema),
    defaultValues: {
      direct: buildRowDefaults('DIRECT', existingDirect, defaults),
      indirect: buildRowDefaults('INDIRECT', existingIndirect, defaults),
    },
  });

  useEffect(() => {
    form.reset({
      direct: buildRowDefaults('DIRECT', existingDirect, defaults),
      indirect: buildRowDefaults('INDIRECT', existingIndirect, defaults),
    });
  }, [existingDirect, existingIndirect, defaults, form]);

  const directIncluded = form.watch('direct.included');
  const indirectIncluded = form.watch('indirect.included');
  const isDirty = form.formState.isDirty;
  const prevDirtyRef = useRef(false);
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  useEffect(() => {
    if (isDirty && !prevDirtyRef.current) {
      onDirtyChangeRef.current?.(true);
    }
    prevDirtyRef.current = isDirty;
  }, [isDirty]);

  const handleSubmit = form.handleSubmit(async (values) => {
    form.clearErrors();
    const payload = toPayload(attributeId, values);
    const parsed = savePlanAssessmentItemsRequestSchema.safeParse(payload);

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const [, idx, field] = issue.path;
        if (typeof idx === 'number' && typeof field === 'string') {
          const itemAtIdx = payload.items[idx];
          const section = itemAtIdx?.measurementType === 'DIRECT' ? 'direct' : 'indirect';
          form.setError(`${section}.${field}` as keyof AttributeFormValues, {
            type: 'manual',
            message: issue.message,
          });
        } else {
          form.setError('root', { type: 'manual', message: issue.message });
        }
      }
      return;
    }

    if (values.direct.included && values.direct.courseIds.length === 0) {
      form.setError('direct.courseIds', {
        type: 'manual',
        message: 'La medición directa requiere al menos 1 curso alineado.',
      });
      return;
    }

    await onSave(parsed.data);
  });

  const renderSection = (section: 'direct' | 'indirect', title: string, included: boolean) => {
    const errors = form.formState.errors[section];
    const idPrefix = `${attributeId}-${section}`;

    return (
      <fieldset
        disabled={readOnly || isSaving}
        className="space-y-4 rounded-md border border-border bg-background p-4"
      >
        <div className="flex items-center justify-between gap-3">
          <legend className="text-sm font-semibold text-foreground">{title}</legend>
          <div className="flex items-center gap-2">
            <Controller
              control={form.control}
              name={`${section}.included`}
              render={({ field }) => (
                <Checkbox
                  id={`${idPrefix}-included`}
                  checked={field.value}
                  onChange={(event) => field.onChange(event.target.checked)}
                  disabled={readOnly || isSaving}
                />
              )}
            />
            <Label htmlFor={`${idPrefix}-included`} className="cursor-pointer text-sm">
              Incluir {title.toLowerCase()}
            </Label>
          </div>
        </div>

        {included ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-focus`}>Enfoque</Label>
              <Input
                id={`${idPrefix}-focus`}
                aria-describedby={errors?.focus ? `${idPrefix}-focus-err` : undefined}
                {...form.register(`${section}.focus`)}
              />
              {errors?.focus ? (
                <p id={`${idPrefix}-focus-err`} className="text-xs text-danger">
                  {errors.focus.message}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-weight`}>Peso (%)</Label>
                <Input
                  id={`${idPrefix}-weight`}
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  aria-describedby={errors?.weight ? `${idPrefix}-weight-err` : undefined}
                  {...form.register(`${section}.weight`)}
                />
                {errors?.weight ? (
                  <p id={`${idPrefix}-weight-err`} className="text-xs text-danger">
                    {errors.weight.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`${idPrefix}-target`}>Meta (%)</Label>
                <Input
                  id={`${idPrefix}-target`}
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  aria-describedby={errors?.target ? `${idPrefix}-target-err` : undefined}
                  {...form.register(`${section}.target`)}
                />
                {errors?.target ? (
                  <p id={`${idPrefix}-target-err`} className="text-xs text-danger">
                    {errors.target.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-method`}>Método</Label>
              <Input
                id={`${idPrefix}-method`}
                aria-describedby={errors?.method ? `${idPrefix}-method-err` : undefined}
                {...form.register(`${section}.method`)}
              />
              {errors?.method ? (
                <p id={`${idPrefix}-method-err`} className="text-xs text-danger">
                  {errors.method.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-evidence`}>Evidencia</Label>
              <Input
                id={`${idPrefix}-evidence`}
                aria-describedby={errors?.evidence ? `${idPrefix}-evidence-err` : undefined}
                {...form.register(`${section}.evidence`)}
              />
              {errors?.evidence ? (
                <p id={`${idPrefix}-evidence-err`} className="text-xs text-danger">
                  {errors.evidence.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-responsible`}>Responsable</Label>
              <Input
                id={`${idPrefix}-responsible`}
                aria-describedby={`${idPrefix}-responsible-help${errors?.responsible ? ` ${idPrefix}-responsible-err` : ''}`}
                {...form.register(`${section}.responsible`)}
              />
              <p id={`${idPrefix}-responsible-help`} className="text-xs text-muted-foreground">
                Indica el cargo o la función, no nombres de personas.
              </p>
              {errors?.responsible ? (
                <p id={`${idPrefix}-responsible-err`} className="text-xs text-danger">
                  {errors.responsible.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-frequency`}>Frecuencia</Label>
              <Input
                id={`${idPrefix}-frequency`}
                aria-describedby={errors?.frequency ? `${idPrefix}-frequency-err` : undefined}
                {...form.register(`${section}.frequency`)}
              />
              {errors?.frequency ? (
                <p id={`${idPrefix}-frequency-err`} className="text-xs text-danger">
                  {errors.frequency.message}
                </p>
              ) : null}
            </div>

            {section === 'direct' ? (
              <div className="space-y-2 sm:col-span-2">
                <Label>Cursos alineados ({attributeCode})</Label>
                {coursesForAttribute.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No hay cursos alineados a este atributo en la matriz vigente.
                  </p>
                ) : (
                  <Controller
                    control={form.control}
                    name="direct.courseIds"
                    render={({ field }) => (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {coursesForAttribute.map((course) => {
                          const checked = field.value.includes(course.courseId);
                          const checkboxId = `${idPrefix}-course-${course.courseId}`;
                          return (
                            <div key={course.courseId} className="flex items-center gap-2">
                              <Checkbox
                                id={checkboxId}
                                checked={checked}
                                disabled={readOnly || isSaving}
                                onChange={(event) => {
                                  if (event.target.checked) {
                                    field.onChange([...field.value, course.courseId]);
                                  } else {
                                    field.onChange(
                                      field.value.filter((id) => id !== course.courseId),
                                    );
                                  }
                                }}
                              />
                              <Label htmlFor={checkboxId} className="cursor-pointer text-xs">
                                {course.code} — {course.name}
                              </Label>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  />
                )}
                {errors?.courseIds ? (
                  <p className="text-xs text-danger">{errors.courseIds.message}</p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Esta fila no está incluida para {attributeCode}.
          </p>
        )}
      </fieldset>
    );
  };

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      {form.formState.errors.root?.message ? (
        <Alert variant="danger">
          <AlertDescription>{form.formState.errors.root.message}</AlertDescription>
        </Alert>
      ) : null}

      {submitError ? (
        <Alert variant="danger">
          <AlertDescription>{submitError}</AlertDescription>
        </Alert>
      ) : null}

      {renderSection('direct', 'Medición directa', directIncluded)}
      {renderSection('indirect', 'Medición indirecta', indirectIncluded)}

      {!readOnly ? (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {isSaved && !isDirty && !isSaving ? (
            <span
              role="status"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-success"
            >
              <CheckCircle2 className="size-4" aria-hidden="true" />
              Atributo guardado
            </span>
          ) : null}
          <Button type="submit" disabled={isSaving || !isDirty}>
            {isSaving ? 'Guardando…' : 'Guardar atributo'}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
