import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  markNotEvaluatedRequestSchema,
  NOT_EVALUATED_REASONS,
  type MarkNotEvaluatedRequestDto,
  type MeasurementRecordDetailDto,
} from '@sigoa/shared';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useMarkNotEvaluated } from '../hooks';
import {
  getMeasurementErrorMessage,
  NOT_EVALUATED_REASON_LABELS,
} from '../lib/measurement-error-message';

export interface NotEvaluatedDialogProps {
  readonly open: boolean;
  readonly measurementId: string;
  readonly record: MeasurementRecordDetailDto | null;
  readonly onOpenChange: (open: boolean) => void;
}

export function NotEvaluatedDialog({
  open,
  measurementId,
  record,
  onOpenChange,
}: NotEvaluatedDialogProps) {
  const mutation = useMarkNotEvaluated();

  const form = useForm<MarkNotEvaluatedRequestDto>({
    resolver: zodResolver(markNotEvaluatedRequestSchema),
    defaultValues: {
      reason: record?.notEvaluatedReason ?? 'DID_NOT_SUBMIT',
      detail: record?.notEvaluatedDetail ?? null,
      teacherComment: record?.teacherComment ?? null,
    },
  });

  useEffect(() => {
    if (open && record) {
      mutation.reset();
      form.reset({
        reason: record.notEvaluatedReason ?? 'DID_NOT_SUBMIT',
        detail: record.notEvaluatedDetail ?? null,
        teacherComment: record.teacherComment ?? null,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record?.id]);

  const selectedReason = useWatch({ control: form.control, name: 'reason' });
  const isSubmitting = mutation.isPending;

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!record || isSubmitting) {
      return;
    }

    try {
      await mutation.mutateAsync({
        measurementId,
        studentId: record.studentId,
        reason: values.reason,
        detail: values.reason === 'OTHER' ? values.detail : null,
        teacherComment: values.teacherComment ?? null,
      });
      onOpenChange(false);
    } catch {
      // El error se muestra en la alerta del diálogo
    }
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSubmitting) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Marcar como «No evaluado»</DialogTitle>
          <DialogDescription>
            {record
              ? `Estudiante: ${record.student.fullName} (${record.student.code}). Se eliminarán los puntajes registrados previamente.`
              : 'Selecciona el motivo por el cual el estudiante no fue evaluado.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="not-evaluated-reason">Motivo</Label>
            <select
              id="not-evaluated-reason"
              aria-label="Motivo de no evaluado"
              className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              disabled={isSubmitting}
              {...form.register('reason', {
                onChange: (event: React.ChangeEvent<HTMLSelectElement>) => {
                  if (event.target.value !== 'OTHER') {
                    form.setValue('detail', null, { shouldValidate: true });
                  }
                },
              })}
            >
              {NOT_EVALUATED_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {NOT_EVALUATED_REASON_LABELS[reason]}
                </option>
              ))}
            </select>
            {form.formState.errors.reason ? (
              <p role="alert" className="text-xs text-destructive">
                {form.formState.errors.reason.message}
              </p>
            ) : null}
          </div>

          {selectedReason === 'OTHER' ? (
            <div className="space-y-1.5">
              <Label htmlFor="not-evaluated-detail">Detalle del motivo</Label>
              <Input
                id="not-evaluated-detail"
                placeholder="Especifica el motivo…"
                disabled={isSubmitting}
                {...form.register('detail')}
              />
              {form.formState.errors.detail ? (
                <p role="alert" className="text-xs text-destructive">
                  {form.formState.errors.detail.message}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="not-evaluated-comment">Comentario del docente (opcional)</Label>
            <Textarea
              id="not-evaluated-comment"
              rows={2}
              placeholder="Comentario opcional…"
              disabled={isSubmitting}
              {...form.register('teacherComment')}
            />
          </div>

          {mutation.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {getMeasurementErrorMessage(
                mutation.error,
                'No se pudo marcar al estudiante como no evaluado.',
              )}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Guardando…' : 'Confirmar no evaluado'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
