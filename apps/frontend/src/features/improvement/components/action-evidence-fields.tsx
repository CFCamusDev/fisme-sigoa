import { useId } from 'react';
import { useFieldArray, type Control, type UseFormReturn } from 'react-hook-form';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface EvidenceValue {
  url: string;
  description: string;
}

interface EvidenceFormValues {
  evidences: EvidenceValue[];
}

export const EMPTY_EVIDENCE: EvidenceValue = { url: '', description: '' };

export interface ActionEvidenceFieldsProps<T extends EvidenceFormValues> {
  readonly form: UseFormReturn<T>;
  readonly maxEvidences: number;
}

/**
 * Conjunto de evidencias (enlace https y descripción, de 1 a N) compartido por el seguimiento
 * (HU-066) y el informe (HU-067). Solo tokens de diseño; accesible por teclado.
 */
export function ActionEvidenceFields<T extends EvidenceFormValues>({
  form,
  maxEvidences,
}: ActionEvidenceFieldsProps<T>) {
  const uid = useId();
  // `T` extiende `EvidenceFormValues`: el campo `evidences` existe en cualquier formulario que lo use.
  const typedForm = form as unknown as UseFormReturn<EvidenceFormValues>;
  const { fields, append, remove } = useFieldArray({
    control: form.control as unknown as Control<EvidenceFormValues>,
    name: 'evidences',
  });
  const errors = typedForm.formState.errors;
  const evidencesError = errors.evidences?.root?.message ?? errors.evidences?.message;

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-foreground">Evidencias</legend>
      {fields.map((field, index) => {
        const urlId = `${uid}-url-${field.id}`;
        const descriptionId = `${uid}-description-${field.id}`;
        const itemErrors = errors.evidences?.[index];
        return (
          <div key={field.id} className="grid gap-3 sm:grid-cols-[2fr_2fr_auto] sm:items-start">
            <div className="space-y-1.5">
              <Label htmlFor={urlId}>Enlace https de la evidencia {index + 1}</Label>
              <Input
                id={urlId}
                type="url"
                placeholder="https://"
                aria-invalid={!!itemErrors?.url}
                aria-describedby={itemErrors?.url ? `${urlId}-error` : undefined}
                {...typedForm.register(`evidences.${index}.url`)}
              />
              {itemErrors?.url && (
                <p id={`${urlId}-error`} role="alert" className="text-xs text-destructive">
                  {itemErrors.url.message}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={descriptionId}>Descripción de la evidencia {index + 1}</Label>
              <Input
                id={descriptionId}
                aria-invalid={!!itemErrors?.description}
                aria-describedby={itemErrors?.description ? `${descriptionId}-error` : undefined}
                {...typedForm.register(`evidences.${index}.description`)}
              />
              {itemErrors?.description && (
                <p id={`${descriptionId}-error`} role="alert" className="text-xs text-destructive">
                  {itemErrors.description.message}
                </p>
              )}
            </div>
            {fields.length > 1 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="sm:mt-6"
                onClick={() => remove(index)}
                aria-label={`Quitar evidencia ${index + 1}`}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Quitar
              </Button>
            )}
          </div>
        );
      })}
      {evidencesError && (
        <p role="alert" className="text-xs text-destructive">
          {evidencesError}
        </p>
      )}
      {fields.length < maxEvidences && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => append({ ...EMPTY_EVIDENCE })}
        >
          <Plus className="size-4" aria-hidden="true" />
          Agregar evidencia
        </Button>
      )}
    </fieldset>
  );
}
