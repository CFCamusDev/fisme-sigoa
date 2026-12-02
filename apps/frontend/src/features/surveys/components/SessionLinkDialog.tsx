import { useEffect, useState } from 'react';
import type { SurveyDto } from '@sigoa/shared';
import { Copy } from 'lucide-react';
import { FormDialog } from '@/components/common/form-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSetSessionLink } from '../hooks/use-set-session-link';
import { getSurveyErrorMessage } from '../lib/survey-error-message';
import { SessionLinkQr } from './SessionLinkQr';

export interface SessionLinkDialogProps {
  readonly sessionId: string;
  readonly survey: SurveyDto | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

type CopyStatus = 'idle' | 'copied' | 'failed';

export function SessionLinkDialog({
  sessionId,
  survey,
  open,
  onOpenChange,
}: SessionLinkDialogProps) {
  const mutation = useSetSessionLink(sessionId);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');

  useEffect(() => {
    if (open) {
      mutation.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, survey?.id]);

  const result = mutation.data;
  const isActive = result ? result.active : (survey?.sessionLinkActive ?? false);
  const url = result?.active ? result.url : null;
  const busy = mutation.isPending;

  const run = async (enabled: boolean) => {
    if (!survey) {
      return;
    }
    setCopyStatus('idle');
    try {
      await mutation.mutateAsync({ surveyId: survey.id, enabled });
    } catch {
      // El error se muestra en el diálogo mediante mutation.error.
    }
  };

  const copyUrl = async () => {
    if (!url) {
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Enlace de sesión"
      description="Muestra el código QR en la reunión para que los asistentes respondan la encuesta desde su celular."
      size="lg"
      busy={busy}
    >
      <div className="space-y-4">
        {mutation.error && (
          <Alert variant="danger">
            <AlertDescription>{getSurveyErrorMessage(mutation.error)}</AlertDescription>
          </Alert>
        )}

        {survey && (
          <p className="text-foreground text-sm">
            Encuesta: <span className="font-semibold">{survey.title}</span>
          </p>
        )}

        {!isActive && (
          <>
            <p className="text-muted-foreground text-sm">
              Activa el enlace para mostrar el código QR en la reunión. Puedes desactivarlo cuando
              termine la sesión.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={busy}
              >
                Cerrar
              </Button>
              <Button type="button" onClick={() => void run(true)} disabled={busy || !survey}>
                {busy ? 'Activando…' : 'Activar enlace'}
              </Button>
            </div>
          </>
        )}

        {isActive && (
          <>
            {url ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="session-link-url">Dirección del enlace</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="session-link-url"
                      readOnly
                      value={url}
                      className="bg-muted text-foreground font-mono"
                      onFocus={(event) => event.currentTarget.select()}
                    />
                    <Button type="button" variant="outline" onClick={() => void copyUrl()}>
                      <Copy className="size-4" aria-hidden="true" />
                      <span>Copiar</span>
                    </Button>
                  </div>
                  <p role="status" aria-live="polite" className="text-muted-foreground text-sm">
                    {copyStatus === 'copied' && 'Enlace copiado.'}
                    {copyStatus === 'failed' &&
                      'No se pudo copiar. Selecciona la dirección y cópiala manualmente.'}
                  </p>
                </div>
                <div className="flex justify-center">
                  <SessionLinkQr url={url} />
                </div>
              </div>
            ) : (
              <Alert>
                <AlertDescription>
                  El enlace está activo. Por seguridad la dirección no se puede volver a mostrar;
                  genera un enlace nuevo para proyectarla.
                </AlertDescription>
              </Alert>
            )}

            <Alert variant="warning">
              <AlertDescription>
                Al generar un enlace nuevo, el anterior deja de funcionar de inmediato.
              </AlertDescription>
            </Alert>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void run(false)}
                disabled={busy}
              >
                Desactivar enlace
              </Button>
              <Button type="button" onClick={() => void run(true)} disabled={busy}>
                {busy ? 'Generando…' : 'Generar nuevo enlace'}
              </Button>
            </div>
          </>
        )}
      </div>
    </FormDialog>
  );
}
