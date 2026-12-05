import { useId, useRef, useState, type ChangeEvent } from 'react';
import { CircleAlert, FileText, PenLine } from 'lucide-react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { readableApiMessage } from '@/lib/validation-errors';
import { useSignMinutes } from '../hooks/use-sign-minutes';
import { getMinutesErrorMessage } from '../lib/minutes-error-message';
import { formatMinutesFileSize, validateSignedMinutesPdf } from '../lib/signed-pdf';

export interface MinutesSignPanelProps {
  readonly minutes: MinutesDto;
}

function resolveSignErrorMessage(error: unknown): string {
  const status =
    error && typeof error === 'object' ? (error as { status?: number }).status : undefined;
  if (status === 403) {
    return 'No tienes permiso para firmar actas.';
  }
  if (status === 404) {
    return 'El acta cambió; revisa su estado y vuelve a intentarlo.';
  }
  if (status === 409) {
    const serverMessage = readableApiMessage(error, '');
    if (serverMessage.includes('cerrado') || serverMessage.includes('anulado')) {
      return serverMessage;
    }
    return 'El acta cambió; revisa su estado y vuelve a intentarlo.';
  }
  return getMinutesErrorMessage(error);
}

/**
 * Carga del PDF firmado del acta En revisión (HU-045, RF-045): elige el archivo, confirma que la firma
 * es irreversible y la envía; con un clic repetido solo viaja una petición.
 */
export function MinutesSignPanel({ minutes }: MinutesSignPanelProps) {
  const uid = useId();
  const mutation = useSignMinutes(minutes.sessionId);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const inputId = `${uid}-pdf`;
  const helpId = `${uid}-pdf-help`;
  const errorId = `${uid}-pdf-error`;
  const pending = mutation.isPending;

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    setFile(selected);
    setFileError(selected ? validateSignedMinutesPdf(selected) : null);
    setActionError(null);
  }

  function handleOpenConfirm() {
    const problem = validateSignedMinutesPdf(file);
    if (problem) {
      setFileError(problem);
      inputRef.current?.focus();
      return;
    }
    setFileError(null);
    setActionError(null);
    setConfirmOpen(true);
  }

  function handleConfirm() {
    if (!file || pending) {
      return;
    }
    mutation.mutate(
      { minutesId: minutes.id, file, expectedUpdatedAt: minutes.updatedAt },
      {
        onSuccess: () => {
          setConfirmOpen(false);
        },
        onError: (error) => {
          setConfirmOpen(false);
          setActionError(resolveSignErrorMessage(error));
        },
      },
    );
  }

  return (
    <section
      aria-labelledby={`${uid}-title`}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id={`${uid}-title`} className="text-base font-semibold">
          Firmar acta
        </h2>
        <p className="text-muted-foreground text-sm">
          Sube el PDF del acta firmada por el Comité. Quedará como evidencia oficial y el acta ya no
          se podrá modificar.
        </p>
      </div>

      {actionError && (
        <Alert variant="danger" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-1.5">
        <Label htmlFor={inputId}>PDF del acta firmada</Label>
        <Input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="application/pdf"
          disabled={pending}
          onChange={handleChange}
          aria-invalid={Boolean(fileError)}
          aria-describedby={fileError ? `${helpId} ${errorId}` : helpId}
        />
        <p id={helpId} className="text-muted-foreground text-xs">
          Archivo PDF, máximo 10 MB.
        </p>
        {file && (
          <p className="text-foreground inline-flex items-center gap-1.5 text-sm">
            <FileText className="size-4" aria-hidden="true" />
            {file.name} ({formatMinutesFileSize(file.size)})
          </p>
        )}
        {fileError && (
          <p id={errorId} role="alert" className="text-destructive text-xs">
            {fileError}
          </p>
        )}
      </div>

      <Button
        type="button"
        disabled={pending || !file}
        aria-busy={pending}
        onClick={handleOpenConfirm}
      >
        <PenLine className="size-4" aria-hidden="true" />
        <span>{pending ? 'Firmando…' : 'Firmar acta'}</span>
      </Button>

      <Dialog open={confirmOpen} onOpenChange={(open) => !pending && setConfirmOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar la firma del acta</DialogTitle>
            <DialogDescription>
              Una vez firmada, el acta no podrá modificarse. Se guardará el PDF
              {file ? ` «${file.name}»` : ''} como evidencia oficial.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={pending}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={handleConfirm} disabled={pending} aria-busy={pending}>
              {pending ? 'Firmando…' : 'Confirmar firma'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
