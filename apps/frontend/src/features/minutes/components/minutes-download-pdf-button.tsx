import { AlertCircle, Download } from 'lucide-react';
import { Can } from '@/components/common/can';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { saveBlobFile } from '@/lib/blob-download';
import { useDownloadMinutesPdf } from '../hooks/use-download-minutes-pdf';
import { getMinutesErrorMessage } from '../lib/minutes-error-message';

export interface MinutesDownloadPdfButtonProps {
  readonly minutesId: string;
  readonly minutesNumber: string;
  readonly templateVersionNumber?: number;
}

function buildFallbackFileName(minutesNumber: string, versionNumber?: number): string {
  const sanitized = minutesNumber
    .toLowerCase()
    .replace(/[^a-z0-9-.]/g, '-')
    .replace(/^-+|-+$/g, '');
  const versionSuffix = versionNumber ? `-v${versionNumber}` : '';
  return sanitized.length > 0 ? `acta-${sanitized}${versionSuffix}.pdf` : 'acta.pdf';
}

/**
 * Botón para descargar el acta en PDF institucional desde su versión de plantilla (HU-047, RF-047).
 */
export function MinutesDownloadPdfButton({
  minutesId,
  minutesNumber,
  templateVersionNumber,
}: MinutesDownloadPdfButtonProps) {
  const download = useDownloadMinutesPdf();

  const handleDownload = async () => {
    try {
      const result = await download.mutateAsync({
        minutesId,
        fallbackFileName: buildFallbackFileName(minutesNumber, templateVersionNumber),
      });
      saveBlobFile(result.blob, result.fileName);
    } catch {
      // El estado de error de la mutación muestra la alerta accesible.
    }
  };

  return (
    <Can permission="documento.descargar" scope="GLOBAL">
      <div className="flex flex-col items-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => void handleDownload()}
          disabled={download.isPending}
          aria-busy={download.isPending}
        >
          <Download className="size-4" aria-hidden="true" />
          <span>{download.isPending ? 'Generando PDF…' : 'Descargar PDF'}</span>
        </Button>
        {download.isError && (
          <Alert variant="destructive" role="alert" className="max-w-sm">
            <AlertCircle className="size-4" aria-hidden="true" />
            <AlertDescription>{getMinutesErrorMessage(download.error)}</AlertDescription>
          </Alert>
        )}
      </div>
    </Can>
  );
}
