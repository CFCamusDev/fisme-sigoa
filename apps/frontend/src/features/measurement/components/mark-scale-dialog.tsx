import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ALIGNMENT_MARK_SCALE_MAX_LABELS,
  updateAlignmentMarkScaleRequestSchema,
  type UpdateAlignmentMarkScaleRequest,
} from '@sigoa/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormDialog } from '@/components/common/form-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getAlignmentErrorMessage } from '../lib/alignment-error-message';

export interface MarkScaleDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly initialScale: readonly string[];
  readonly busy?: boolean;
  readonly onSubmitScale: (markScale: readonly string[]) => Promise<void>;
}

export function MarkScaleDialog({
  open,
  onOpenChange,
  initialScale,
  busy = false,
  onSubmitScale,
}: MarkScaleDialogProps) {
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<UpdateAlignmentMarkScaleRequest>({
    resolver: zodResolver(updateAlignmentMarkScaleRequestSchema),
    defaultValues: {
      markScale: initialScale.length > 0 ? [...initialScale] : ['X'],
    },
  });

  useEffect(() => {
    if (open) {
      setSubmitError(null);
      form.reset({
        markScale: initialScale.length > 0 ? [...initialScale] : ['X'],
      });
    }
  }, [form, initialScale, open]);

  const labels = form.watch('markScale');
  const isSubmitting = busy || form.formState.isSubmitting;

  const handleAddLabel = () => {
    if (labels.length >= ALIGNMENT_MARK_SCALE_MAX_LABELS) {
      return;
    }
    form.setValue('markScale', [...labels, ''], { shouldValidate: false });
  };

  const handleRemoveLabel = (index: number) => {
    if (labels.length <= 1) {
      return;
    }
    form.setValue(
      'markScale',
      labels.filter((_, currentIndex) => currentIndex !== index),
      { shouldValidate: true },
    );
  };

  const handleSubmit = form.handleSubmit(async (values) => {
    setSubmitError(null);
    try {
      await onSubmitScale(values.markScale);
      onOpenChange(false);
    } catch (error) {
      setSubmitError(getAlignmentErrorMessage(error, 'No se pudo guardar la escala de marcas.'));
    }
  });

  const scaleError =
    form.formState.errors.markScale?.message ?? form.formState.errors.markScale?.root?.message;

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Configurar escala de marcas"
      description="Define entre 1 y 6 etiquetas disponibles para marcar las celdas de la matriz."
      busy={isSubmitting}
    >
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
        <p className="text-xs text-muted-foreground">
          No se puede quitar una etiqueta que esté en uso en la matriz; para reemplazarla, agrega la
          nueva y vacía las celdas anteriores.
        </p>

        <div className="space-y-2">
          {labels.map((_, index) => {
            const fieldError = form.formState.errors.markScale?.[index]?.message;
            return (
              <div key={index} className="space-y-1">
                <div className="flex items-center gap-2">
                  <Input
                    aria-label={`Etiqueta ${index + 1}`}
                    placeholder="Ej. X, Introduce, Refuerza"
                    disabled={isSubmitting}
                    {...form.register(`markScale.${index}`)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={`Quitar etiqueta ${index + 1}`}
                    disabled={isSubmitting || labels.length <= 1}
                    onClick={() => handleRemoveLabel(index)}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
                {fieldError && <p className="text-xs text-destructive">{fieldError}</p>}
              </div>
            );
          })}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isSubmitting || labels.length >= ALIGNMENT_MARK_SCALE_MAX_LABELS}
          onClick={handleAddLabel}
        >
          <Plus className="mr-2 size-4" aria-hidden="true" />
          Agregar etiqueta
        </Button>

        {scaleError && (
          <p role="alert" className="text-sm text-destructive">
            {scaleError}
          </p>
        )}

        {submitError && (
          <p role="alert" className="text-sm text-destructive">
            {submitError}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Guardando…' : 'Guardar escala'}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}
