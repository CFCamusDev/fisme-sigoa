import type { AlignmentMatrixViewDto } from '@sigoa/shared';
import { Download, Plus, Settings2 } from 'lucide-react';
import { Can } from '@/components/common/can';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';

export interface AlignmentMatrixToolbarProps {
  readonly view: AlignmentMatrixViewDto;
  readonly isOpening: boolean;
  readonly isDownloading: boolean;
  readonly onOpenMatrix: () => void;
  readonly onConfigureScale: () => void;
  readonly onDownloadPdf: () => void;
}

export function AlignmentMatrixToolbar({
  view,
  isOpening,
  isDownloading,
  onOpenMatrix,
  onConfigureScale,
  onDownloadPdf,
}: AlignmentMatrixToolbarProps) {
  const isCurrentPlan = view.studyPlan.status === 'CURRENT';
  const hasMatrix = view.matrix !== null;

  return (
    <section
      aria-label="Resumen y acciones de la matriz"
      className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-foreground">
          {`Currículo ${view.studyPlan.curriculumNumber} · Versión ${view.studyPlan.version}`}
        </span>
        <StatusBadge status={view.studyPlan.status} />
        <span className="text-sm text-muted-foreground">
          {`Catálogo v${view.catalogVersion.number}`}
        </span>
        {view.matrix && (
          <span className="text-sm text-muted-foreground">
            {`Escala: ${view.matrix.markScale.join(' / ')}`}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!hasMatrix && isCurrentPlan && (
          <Can permission="matriz.editar">
            <Button type="button" size="sm" disabled={isOpening} onClick={onOpenMatrix}>
              <Plus className="mr-2 size-4" aria-hidden="true" />
              {isOpening ? 'Creando matriz…' : 'Crear matriz'}
            </Button>
          </Can>
        )}

        {hasMatrix && isCurrentPlan && (
          <Can permission="matriz.editar">
            <Button type="button" variant="outline" size="sm" onClick={onConfigureScale}>
              <Settings2 className="mr-2 size-4" aria-hidden="true" />
              Configurar escala
            </Button>
          </Can>
        )}

        {hasMatrix && (
          <Can permission="documento.descargar">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isDownloading}
              onClick={onDownloadPdf}
            >
              <Download className="mr-2 size-4" aria-hidden="true" />
              {isDownloading ? 'Generando PDF…' : 'Descargar PDF'}
            </Button>
          </Can>
        )}
      </div>
    </section>
  );
}
