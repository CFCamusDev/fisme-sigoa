import { useState } from 'react';
import { CircleAlert, Download } from 'lucide-react';
import { Can } from '@/components/common/can';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-error';
import { saveBlobFile } from '@/lib/blob-download';
import { useDownloadImprovementPlanAnnex } from '../hooks';

export interface DownloadAnnex4ButtonProps {
  readonly planId: string;
}

const FALLBACK_ERROR = 'No se pudo descargar el Anexo 4.';

/**
 * Botón «Descargar Anexo 4» (HU-068). Visible solo con `documento.descargar`; se deshabilita
 * mientras se genera el PDF para no enviar la petición dos veces.
 */
export function DownloadAnnex4Button({ planId }: DownloadAnnex4ButtonProps) {
  const download = useDownloadImprovementPlanAnnex();
  const [error, setError] = useState<string | null>(null);

  async function handleDownload() {
    setError(null);
    try {
      const { blob, fileName } = await download.mutateAsync(planId);
      saveBlobFile(blob, fileName);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : FALLBACK_ERROR);
    }
  }

  return (
    <Can permission="documento.descargar" scope="GLOBAL">
      <div className="space-y-2">
        <Button
          type="button"
          size="sm"
          disabled={download.isPending}
          onClick={() => void handleDownload()}
        >
          <Download className="mr-1.5 size-4" aria-hidden="true" />
          {download.isPending ? 'Generando PDF…' : 'Descargar Anexo 4'}
        </Button>
        {error ? (
          <Alert variant="danger" role="alert">
            <CircleAlert aria-hidden="true" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </Can>
  );
}
