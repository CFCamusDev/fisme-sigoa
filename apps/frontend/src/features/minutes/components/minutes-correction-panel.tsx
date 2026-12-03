import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { FilePenLine } from 'lucide-react';
import { correctMinutesBodySchema, MAX_MINUTES_CORRECTION_REASON_LENGTH } from '@sigoa/shared';
import type { MinutesDto } from '@sigoa/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { readableApiMessage } from '@/lib/validation-errors';
import { useCorrectMinutes } from '../hooks/use-correct-minutes';
import { getMinutesErrorMessage } from '../lib/minutes-error-message';

export interface MinutesCorrectionPanelProps {
  readonly minutes: MinutesDto;
  /** Se invoca con la corrección creada (p. ej. para volver al acta vigente de la sesión). */
  readonly onCorrected?: (correction: MinutesDto) => void;
}

const STALE_MESSAGE = 'El acta cambió; revisa su estado y vuelve a intentarlo.';

function resolveCorrectErrorMessage(error: unknown): string {
  const status =
    error && typeof error === 'object' ? (error as { status?: number }).status : undefined;
  if (status === 403) {
    return 'No tienes permiso para corregir actas.';
  }
  if (status === 404) {
    return STALE_MESSAGE;
  }
  if (status === 409) {
    return readableApiMessage(error, '') || STALE_MESSAGE;
  }
  return getMinutesErrorMessage(error);
}

/**
 * Corrección de un acta Firmada (HU-046, RF-046): pide el motivo y crea un acta nueva en Borrador que
 * referencia a la original. La original no cambia hasta que se firme la corrección.
 */
export function MinutesCorrectionPanel({ minutes, onCorrected }: MinutesCorrectionPanelProps) {
  const headingId = useId();
  const reasonId = useId();
  const reasonErrorId = useId();
  const counterId = useId();
  const mutation = useCorrectMinutes(minutes.sessionId);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const pending = mutation.isPending;

  useEffect(() => {
    if (wasOpen.current && !open) {
      triggerRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  function handleOpen() {
    setReason('');
    setReasonError(null);
    setActionError(null);
    setOpen(true);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const parsed = correctMinutesBodySchema.safeParse({ reason });
    if (!parsed.success) {
      setReasonError(
        parsed.error.issues[0]?.message ?? 'El motivo de la corrección es obligatorio.',
      );
      return;
    }
    setReasonError(null);
    mutation.mutate(
      { minutesId: minutes.id, body: parsed.data },
      {
        onSuccess: (correction) => {
          setOpen(false);
          onCorrected?.(correction);
        },
        onError: (error) => {
          setActionError(resolveCorrectErrorMessage(error));
        },
      },
    );
  }

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id={headingId} className="text-base font-semibold">
          Corregir acta
        </h2>
        <p className="text-muted-foreground text-sm">
          Si el acta firmada tiene un error, crea un acta de corrección. La original no se modifica
          y quedará anulada cuando se firme la corrección.
        </p>
      </div>

      <Button ref={triggerRef} type="button" onClick={handleOpen}>
        <FilePenLine className="size-4" aria-hidden="true" />
        <span>Corregir acta</span>
      </Button>

      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Corregir acta firmada</DialogTitle>
            <DialogDescription>
              Se creará un acta nueva en Borrador que referencia a esta. La original quedará anulada
              cuando se firme el acta de corrección.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {actionError && (
              <Alert variant="danger" role="alert">
                <AlertDescription>{actionError}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-2">
              <Label htmlFor={reasonId}>Motivo de la corrección</Label>
              <Textarea
                id={reasonId}
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  if (reasonError) {
                    setReasonError(null);
                  }
                }}
                maxLength={MAX_MINUTES_CORRECTION_REASON_LENGTH}
                rows={4}
                disabled={pending}
                required
                placeholder="Describe el error que se corrige…"
                aria-invalid={Boolean(reasonError)}
                aria-describedby={reasonError ? `${counterId} ${reasonErrorId}` : counterId}
              />
              <p id={counterId} className="text-muted-foreground text-xs">
                {reason.length} / {MAX_MINUTES_CORRECTION_REASON_LENGTH} caracteres
              </p>
              {reasonError && (
                <p id={reasonErrorId} role="alert" className="text-destructive text-sm">
                  {reasonError}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={pending}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending} aria-busy={pending}>
                {pending ? 'Creando…' : 'Crear acta de corrección'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
