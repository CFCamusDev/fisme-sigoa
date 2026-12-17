import { useId, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  INSTRUMENT_OBSERVATION_MAX_LENGTH,
  observeInstrumentRequestSchema,
  type InstrumentDto,
  type ObserveInstrumentRequestDto,
} from '@sigoa/shared';
import { CheckCircle2, MessageSquareWarning } from 'lucide-react';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { FormDialog } from '@/components/common/form-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { usePermission } from '@/hooks/use-permission';
import { useApproveInstrument, useObserveInstrument } from '../hooks';
import { getCriterionNoun } from '../lib/format-criteria-count';
import { getInstrumentErrorMessage } from '../lib/instrument-error-message';

export interface InstrumentReviewPanelProps {
  readonly instrument: InstrumentDto;
}

export function InstrumentReviewPanel({ instrument }: InstrumentReviewPanelProps) {
  const { allowed: canApprove } = usePermission('instrumento.aprobar', 'GLOBAL');
  const { allowed: canObserve } = usePermission('instrumento.observar', 'GLOBAL');
  const approveMutation = useApproveInstrument();
  const observeMutation = useObserveInstrument();

  const [approveOpen, setApproveOpen] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [observeOpen, setObserveOpen] = useState(false);
  const [observeServerError, setObserveServerError] = useState<string | null>(null);

  const commentId = useId();
  const commentErrorId = useId();

  const form = useForm<ObserveInstrumentRequestDto>({
    resolver: zodResolver(observeInstrumentRequestSchema),
    defaultValues: { comment: '' },
  });

  const commentValue = useWatch({ control: form.control, name: 'comment' }) ?? '';

  if (instrument.status !== 'PENDING_APPROVAL' || (!canApprove && !canObserve)) {
    return null;
  }

  const handleConfirmApprove = async () => {
    setApproveError(null);
    try {
      await approveMutation.mutateAsync({ instrumentId: instrument.id });
      setApproveOpen(false);
    } catch (error) {
      setApproveError(getInstrumentErrorMessage(error, 'No se pudo aprobar el instrumento.'));
    }
  };

  const handleOpenObserve = () => {
    form.reset({ comment: '' });
    setObserveServerError(null);
    setObserveOpen(true);
  };

  const handleObserveSubmit = form.handleSubmit(async (values) => {
    setObserveServerError(null);
    try {
      await observeMutation.mutateAsync({
        instrumentId: instrument.id,
        comment: values.comment,
      });
      setObserveOpen(false);
    } catch (error) {
      setObserveServerError(
        getInstrumentErrorMessage(error, 'No se pudo registrar la observación.'),
      );
    }
  });

  const commentError = form.formState.errors.comment?.message;
  const noun = getCriterionNoun(instrument.type);

  return (
    <section
      aria-label="Revisión del Comité"
      className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold">Revisión del Comité</h2>
        <p className="text-sm text-muted-foreground">
          Evalúa los {noun.plural} e indicadores del instrumento para aprobarlo u observarlo.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {canObserve ? (
          <Button
            type="button"
            variant="outline"
            disabled={observeMutation.isPending || approveMutation.isPending}
            onClick={handleOpenObserve}
          >
            <MessageSquareWarning className="mr-1.5 size-4" aria-hidden="true" />
            Observar
          </Button>
        ) : null}

        {canApprove ? (
          <Button
            type="button"
            disabled={approveMutation.isPending || observeMutation.isPending}
            onClick={() => {
              setApproveError(null);
              setApproveOpen(true);
            }}
          >
            <CheckCircle2 className="mr-1.5 size-4" aria-hidden="true" />
            Aprobar instrumento
          </Button>
        ) : null}
      </div>

      <ConfirmDialog
        open={approveOpen}
        onOpenChange={setApproveOpen}
        title="¿Aprobar este instrumento?"
        description="Al aprobar, el instrumento queda bloqueado para el semestre y no podrá modificarse."
        confirmLabel="Aprobar"
        pendingLabel="Aprobando…"
        isPending={approveMutation.isPending}
        error={approveError}
        onConfirm={handleConfirmApprove}
      />

      <FormDialog
        open={observeOpen}
        onOpenChange={setObserveOpen}
        title="Observar instrumento"
        description="Indica al docente qué ajustes debe realizar antes de reenviar el instrumento."
        busy={observeMutation.isPending}
      >
        <form onSubmit={handleObserveSubmit} className="space-y-4">
          {observeServerError ? (
            <Alert variant="danger">
              <AlertDescription>{observeServerError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={commentId}>Comentario de observación</Label>
              <span className="text-xs text-muted-foreground">
                {commentValue.length} / {INSTRUMENT_OBSERVATION_MAX_LENGTH}
              </span>
            </div>
            <Textarea
              id={commentId}
              rows={4}
              maxLength={INSTRUMENT_OBSERVATION_MAX_LENGTH}
              placeholder="Describe los cambios o precisiones requeridas…"
              aria-invalid={Boolean(commentError)}
              aria-describedby={commentError ? commentErrorId : undefined}
              disabled={observeMutation.isPending}
              {...form.register('comment')}
            />
            {commentError ? (
              <p id={commentErrorId} className="text-sm text-destructive" role="alert">
                {commentError}
              </p>
            ) : null}
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={observeMutation.isPending}
              onClick={() => setObserveOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={observeMutation.isPending}>
              {observeMutation.isPending ? 'Observando…' : 'Enviar observación'}
            </Button>
          </div>
        </form>
      </FormDialog>
    </section>
  );
}
