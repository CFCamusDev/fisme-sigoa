import { useEffect, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import {
  INSTRUMENT_MAX_CRITERIA,
  INSTRUMENT_RUBRIC_MAX_LEVELS,
  INSTRUMENT_RUBRIC_MIN_LEVELS,
  saveInstrumentCriteriaRequestSchema,
  type InstrumentDto,
  type SaveInstrumentCriteriaRequestDto,
} from '@sigoa/shared';
import { Plus, Trash2 } from 'lucide-react';
import { Can } from '@/components/common/can';
import { EmptyState } from '@/components/common/empty-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatCriteriaCount, getCriterionNoun } from '../lib/format-criteria-count';

interface ScaleLevelForm {
  label: string;
  score: number;
}

interface CriterionFormItem {
  criterionId?: string;
  description: string;
  yesScore: number;
  descriptors: string[];
}

interface EditorFormValues {
  scale: ScaleLevelForm[];
  criteria: CriterionFormItem[];
}

export interface InstrumentCriteriaEditorProps {
  readonly instrument: InstrumentDto;
  readonly readOnly: boolean;
  readonly saving: boolean;
  readonly saveError: string | null;
  readonly onSave: (criteria: SaveInstrumentCriteriaRequestDto['criteria']) => Promise<void>;
  readonly onDirtyChange?: (dirty: boolean) => void;
}

function hasMixedRubricScales(instrument: InstrumentDto): boolean {
  if (instrument.type !== 'RUBRIC' || instrument.criteria.length <= 1) {
    return false;
  }

  const first = instrument.criteria[0]!;
  return instrument.criteria.slice(1).some((criterion) => {
    if (criterion.levels.length !== first.levels.length) {
      return true;
    }
    return criterion.levels.some((level, index) => {
      const ref = first.levels[index]!;
      return level.label !== ref.label || level.score !== ref.score;
    });
  });
}

function buildDefaultScale(instrument: InstrumentDto): ScaleLevelForm[] {
  if (instrument.type !== 'RUBRIC') {
    return [];
  }

  const firstCriterion = instrument.criteria[0];
  if (firstCriterion && firstCriterion.levels.length >= INSTRUMENT_RUBRIC_MIN_LEVELS) {
    return firstCriterion.levels.map((level) => ({
      label: level.label,
      score: level.score,
    }));
  }

  return [
    { label: 'Excelente', score: 4 },
    { label: 'Regular', score: 2 },
    { label: 'No evidencia', score: 0 },
  ];
}

function buildFormValues(instrument: InstrumentDto): EditorFormValues {
  const scale = buildDefaultScale(instrument);

  const criteria: CriterionFormItem[] = instrument.criteria.map((criterion) => {
    if (instrument.type === 'RUBRIC') {
      return {
        criterionId: criterion.id,
        description: criterion.description,
        yesScore: 2,
        descriptors: scale.map((_, index) => criterion.levels[index]?.descriptor ?? ''),
      };
    }

    if (instrument.type === 'CHECKLIST') {
      const yesLevel = criterion.levels.find((level) => level.label === 'Sí');
      return {
        criterionId: criterion.id,
        description: criterion.description,
        yesScore: yesLevel?.score ?? 2,
        descriptors: [],
      };
    }

    return {
      criterionId: criterion.id,
      description: criterion.description,
      yesScore: 0,
      descriptors: [],
    };
  });

  return { scale, criteria };
}

export function InstrumentCriteriaEditor({
  instrument,
  readOnly,
  saving,
  saveError,
  onSave,
  onDirtyChange,
}: InstrumentCriteriaEditorProps) {
  const mixedScales = hasMixedRubricScales(instrument);
  const effectiveReadOnly = readOnly || mixedScales;
  const [validationError, setValidationError] = useState<string | null>(null);

  const form = useForm<EditorFormValues>({
    defaultValues: buildFormValues(instrument),
  });

  const scaleArray = useFieldArray({
    control: form.control,
    name: 'scale',
  });

  const criteriaArray = useFieldArray({
    control: form.control,
    name: 'criteria',
  });

  useEffect(() => {
    form.reset(buildFormValues(instrument));
    setValidationError(null);
  }, [form, instrument]);

  const isDirty = form.formState.isDirty;
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const scaleValues = form.watch('scale');

  const handleAddScaleLevel = () => {
    if (scaleArray.fields.length >= INSTRUMENT_RUBRIC_MAX_LEVELS) {
      return;
    }
    scaleArray.append({ label: `Nivel ${scaleArray.fields.length + 1}`, score: 0 });
    const currentCriteria = form.getValues('criteria');
    currentCriteria.forEach((_, index) => {
      const descriptors = form.getValues(`criteria.${index}.descriptors`);
      form.setValue(`criteria.${index}.descriptors`, [...descriptors, ''], { shouldDirty: true });
    });
  };

  const handleRemoveScaleLevel = (levelIndex: number) => {
    if (scaleArray.fields.length <= INSTRUMENT_RUBRIC_MIN_LEVELS) {
      return;
    }
    scaleArray.remove(levelIndex);
    const currentCriteria = form.getValues('criteria');
    currentCriteria.forEach((_, index) => {
      const descriptors = form.getValues(`criteria.${index}.descriptors`);
      form.setValue(
        `criteria.${index}.descriptors`,
        descriptors.filter((__, idx) => idx !== levelIndex),
        { shouldDirty: true },
      );
    });
  };

  const noun = getCriterionNoun(instrument.type);

  const handleAddCriterion = () => {
    if (criteriaArray.fields.length >= INSTRUMENT_MAX_CRITERIA) {
      return;
    }
    if (instrument.type === 'RUBRIC') {
      const levelCount = form.getValues('scale').length;
      criteriaArray.append({
        description: '',
        yesScore: 2,
        descriptors: Array.from({ length: levelCount }, () => ''),
      });
      return;
    }

    criteriaArray.append({
      description: '',
      yesScore: instrument.type === 'CHECKLIST' ? 2 : 0,
      descriptors: [],
    });
  };

  const handleSubmit = form.handleSubmit(async (values) => {
    setValidationError(null);

    const payloadCriteria: SaveInstrumentCriteriaRequestDto['criteria'] = values.criteria.map(
      (criterion) => {
        const base = {
          ...(criterion.criterionId ? { id: criterion.criterionId } : {}),
          description: criterion.description.trim(),
        };

        if (instrument.type === 'RUBRIC') {
          return {
            ...base,
            levels: values.scale.map((level, levelIndex) => ({
              label: level.label.trim(),
              descriptor: (criterion.descriptors[levelIndex] ?? '').trim(),
              score: Number(level.score),
            })),
          };
        }

        if (instrument.type === 'CHECKLIST') {
          return {
            ...base,
            levels: [
              { label: 'Sí', descriptor: '', score: Number(criterion.yesScore) },
              { label: 'No', descriptor: '', score: 0 },
            ],
          };
        }

        return {
          ...base,
          levels: [
            { label: 'Sí', descriptor: '', score: 0 },
            { label: 'No', descriptor: '', score: 0 },
          ],
        };
      },
    );

    const parsed = saveInstrumentCriteriaRequestSchema.safeParse({ criteria: payloadCriteria });
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues[0]?.message ?? `Revisa los ${noun.plural} y niveles ingresados.`,
      );
      return;
    }

    await onSave(parsed.data.criteria);
  });

  const displayError = validationError ?? saveError;

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      {mixedScales ? (
        <Alert variant="danger">
          <AlertDescription>
            Este instrumento tiene escalas distintas por criterio y se muestra en modo solo lectura.
          </AlertDescription>
        </Alert>
      ) : null}

      {displayError ? (
        <Alert variant="danger" role="alert">
          <AlertDescription>{displayError}</AlertDescription>
        </Alert>
      ) : null}

      {instrument.type === 'RUBRIC' ? (
        <section className="rounded-lg border border-border bg-card p-4 text-card-foreground">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold">Escala de niveles de la rúbrica</h2>
              <p className="text-sm text-muted-foreground">
                Define de 2 a 10 niveles con su etiqueta y puntaje.
              </p>
            </div>
            {!effectiveReadOnly ? (
              <Can permission="instrumento.editar" scope="OWN">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddScaleLevel}
                  disabled={scaleArray.fields.length >= INSTRUMENT_RUBRIC_MAX_LEVELS || saving}
                >
                  <Plus className="mr-1.5 size-4" aria-hidden="true" />
                  Agregar nivel
                </Button>
              </Can>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {scaleArray.fields.map((field, levelIndex) => (
              <div
                key={field.id}
                className="space-y-2 rounded-md border border-border bg-background p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={`scale-label-${levelIndex}`}>Nivel {levelIndex + 1}</Label>
                  {!effectiveReadOnly && scaleArray.fields.length > INSTRUMENT_RUBRIC_MIN_LEVELS ? (
                    <Can permission="instrumento.editar" scope="OWN">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveScaleLevel(levelIndex)}
                        disabled={saving}
                        aria-label={`Quitar nivel ${levelIndex + 1}`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </Can>
                  ) : null}
                </div>
                <Input
                  id={`scale-label-${levelIndex}`}
                  placeholder="Etiqueta"
                  disabled={effectiveReadOnly || saving}
                  {...form.register(`scale.${levelIndex}.label`)}
                />
                <div className="space-y-1">
                  <Label htmlFor={`scale-score-${levelIndex}`}>Puntaje</Label>
                  <Input
                    id={`scale-score-${levelIndex}`}
                    type="number"
                    min={0}
                    max={100}
                    disabled={effectiveReadOnly || saving}
                    {...form.register(`scale.${levelIndex}.score`, { valueAsNumber: true })}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">
              {instrument.type === 'RUBRIC'
                ? 'Criterios y descriptores'
                : instrument.type === 'CHECKLIST'
                  ? 'Ítems de la lista de cotejo'
                  : 'Aspectos de la guía de observación'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {formatCriteriaCount(instrument.type, criteriaArray.fields.length)}
            </p>
          </div>
          {!effectiveReadOnly ? (
            <Can permission="instrumento.editar" scope="OWN">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddCriterion}
                disabled={criteriaArray.fields.length >= INSTRUMENT_MAX_CRITERIA || saving}
              >
                <Plus className="mr-1.5 size-4" aria-hidden="true" />
                Agregar {noun.singular}
              </Button>
            </Can>
          ) : null}
        </div>

        {criteriaArray.fields.length === 0 ? (
          <EmptyState
            title={`Sin ${noun.plural} registrados`}
            description={
              effectiveReadOnly
                ? `Este instrumento aún no tiene ${noun.plural} configurados.`
                : `Agrega al menos ${noun.article} ${noun.singular} para calcular el puntaje máximo.`
            }
          />
        ) : (
          <div className="space-y-4">
            {criteriaArray.fields.map((field, criterionIndex) => (
              <div
                key={field.id}
                className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Label htmlFor={`criterion-desc-${criterionIndex}`}>
                      {noun.capitalizedSingular} {criterionIndex + 1}
                    </Label>
                    <Input
                      id={`criterion-desc-${criterionIndex}`}
                      placeholder={`Describe el ${noun.singular} a evaluar`}
                      disabled={effectiveReadOnly || saving}
                      {...form.register(`criteria.${criterionIndex}.description`)}
                    />
                  </div>

                  {instrument.type === 'CHECKLIST' ? (
                    <div className="flex items-end gap-3">
                      <div className="w-28 space-y-1.5">
                        <Label htmlFor={`criterion-yes-${criterionIndex}`}>Puntaje Sí</Label>
                        <Input
                          id={`criterion-yes-${criterionIndex}`}
                          type="number"
                          min={1}
                          max={100}
                          disabled={effectiveReadOnly || saving}
                          {...form.register(`criteria.${criterionIndex}.yesScore`, {
                            valueAsNumber: true,
                          })}
                        />
                      </div>
                      <span className="pb-2 text-sm text-muted-foreground">No: 0</span>
                    </div>
                  ) : null}

                  {!effectiveReadOnly ? (
                    <Can permission="instrumento.editar" scope="OWN">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => criteriaArray.remove(criterionIndex)}
                        disabled={saving}
                        aria-label={`Eliminar ${noun.singular} ${criterionIndex + 1}`}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </Can>
                  ) : null}
                </div>

                {instrument.type === 'RUBRIC' ? (
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
                    {scaleValues.map((level, levelIndex) => (
                      <div key={levelIndex} className="space-y-1.5">
                        <Label htmlFor={`criterion-${criterionIndex}-desc-${levelIndex}`}>
                          {level.label.trim() || `Nivel ${levelIndex + 1}`} ({level.score})
                        </Label>
                        <Textarea
                          id={`criterion-${criterionIndex}-desc-${levelIndex}`}
                          rows={2}
                          placeholder="Descriptor del nivel"
                          disabled={effectiveReadOnly || saving}
                          {...form.register(`criteria.${criterionIndex}.descriptors.${levelIndex}`)}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </section>

      {!effectiveReadOnly ? (
        <Can permission="instrumento.editar" scope="OWN">
          <div className="flex justify-end">
            <Button type="submit" disabled={saving || criteriaArray.fields.length === 0}>
              {saving ? 'Guardando…' : `Guardar ${noun.plural}`}
            </Button>
          </div>
        </Can>
      ) : null}
    </form>
  );
}
