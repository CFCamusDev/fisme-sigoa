import { useId } from 'react';
import type { MinutesStatusValue } from '@sigoa/shared';
import { AlertCircle, Download, FileCheck2 } from 'lucide-react';
import { Can } from '@/components/common/can';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { saveBlobFile } from '@/lib/blob-download';
import { useDownloadMinutesPdf } from '../hooks/use-download-minutes-pdf';
import { useDownloadMinutesSignedPdf } from '../hooks/use-download-minutes-signed-pdf';
import { getMinutesErrorMessage } from '../lib/minutes-error-message';

export interface MinutesDownloadActionsProps {
  readonly minutesId: string;
  readonly minutesNumber: string;
  readonly status: MinutesStatusValue;
  readonly templateVersionNumber?: number;
}

function sanitizeNumber(minutesNumber: string): string {
  return minutesNumber
    .toLowerCase()
    .replace(/[^a-z0-9-.]/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildSystemFallbackFileName(minutesNumber: string, versionNumber?: number): string {
  const sanitized = sanitizeNumber(minutesNumber);
  const versionSuffix = versionNumber ? `-v${versionNumber}` : '';
  return sanitized.length > 0 ? `acta-${sanitized}${versionSuffix}.pdf` : 'acta.pdf';
}

function buildSignedFallbackFileName(minutesNumber: string): string {
  const sanitized = sanitizeNumber(minutesNumber);
  return sanitized.length > 0 ? `acta-${sanitized}-firmada.pdf` : 'acta-firmada.pdf';
}

/**
 * Acciones de descarga del acta (HU-047, HU-096 T-096-31, CA13).
 * En Borrador y En revisión ofrece solo el PDF del sistema; en Firmada y Anulada ofrece ambos.
 */
export function MinutesDownloadActions({
  minutesId,
  minutesNumber,
  status,
  templateVersionNumber,
}: MinutesDownloadActionsProps) {
  const descriptionId = useId();
  const systemDownload = useDownloadMinutesPdf();
  const signedDownload = useDownloadMinutesSignedPdf();

  const hasSignedFile = status === 'SIGNED' || status === 'VOIDED';

  const handleSystemDownload = async () => {
    try {
      const result = await systemDownload.mutateAsync({
        minutesId,
        fallbackFileName: buildSystemFallbackFileName(minutesNumber, templateVersionNumber),
      });
      saveBlobFile(result.blob, result.fileName);
    } catch {
      // El estado de error de la mutación muestra la alerta accesible.
    }
  };

  const handleSignedDownload = async () => {
    try {
      const result = await signedDownload.mutateAsync({
        minutesId,
        fallbackFileName: buildSignedFallbackFileName(minutesNumber),
      });
      saveBlobFile(result.blob, result.fileName);
    } catch {
      // El estado de error de la mutación muestra la alerta accesible.
    }
  };

  const activeError = signedDownload.error ?? systemDownload.error;

  return (
    <Can permission="documento.descargar" scope="GLOBAL">
      <div className="flex flex-col items-end gap-2">
        <div className="flex flex-wrap items-center justify-end gap-2">
          {hasSignedFile && (
            <Button
              type="button"
              variant="outline"
              aria-describedby={descriptionId}
              onClick={() => void handleSignedDownload()}
              disabled={signedDownload.isPending}
              aria-busy={signedDownload.isPending}
            >
              <FileCheck2 className="size-4" aria-hidden="true" />
              <span>
                {signedDownload.isPending
                  ? 'Descargando acta firmada…'
                  : 'Descargar acta firmada (escaneada)'}
              </span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            aria-describedby={hasSignedFile ? descriptionId : undefined}
            onClick={() => void handleSystemDownload()}
            disabled={systemDownload.isPending}
            aria-busy={systemDownload.isPending}
          >
            <Download className="size-4" aria-hidden="true" />
            <span>
              {systemDownload.isPending
                ? 'Generando PDF…'
                : hasSignedFile
                  ? 'Descargar PDF del sistema (datos congelados)'
                  : 'Descargar PDF'}
            </span>
          </Button>
        </div>

        {hasSignedFile && (
          <p id={descriptionId} className="max-w-xl text-right text-xs text-muted-foreground">
            El acta firmada es el archivo que se subió al firmar, sin cambios. El PDF del sistema se
            genera con los datos congelados al enviar a revisión.
          </p>
        )}

        {(signedDownload.isError || systemDownload.isError) && activeError && (
          <Alert variant="danger" role="alert" className="max-w-sm">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertDescription>{getMinutesErrorMessage(activeError)}</AlertDescription>
          </Alert>
        )}
      </div>
    </Can>
  );
}
