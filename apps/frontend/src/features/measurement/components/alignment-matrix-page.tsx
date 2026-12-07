import { useCallback, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/hooks/use-permission';
import { saveBlobFile } from '@/lib/blob-download';
import {
  useAlignmentMatrix,
  useDownloadAlignmentMatrixPdf,
  useMarkAlignmentCells,
  useOpenAlignmentMatrix,
  useUpdateAlignmentMarkScale,
} from '../hooks';
import { getAlignmentErrorMessage } from '../lib/alignment-error-message';
import { AlignmentMatrixGrid } from './alignment-matrix-grid';
import { AlignmentMatrixToolbar } from './alignment-matrix-toolbar';
import { MarkScaleDialog } from './mark-scale-dialog';

export interface AlignmentMatrixPageProps {
  readonly studyPlanId: string;
}

export function AlignmentMatrixPage({ studyPlanId }: AlignmentMatrixPageProps) {
  const { allowed: canEdit } = usePermission('matriz.editar');
  const query = useAlignmentMatrix(studyPlanId);
  const openMutation = useOpenAlignmentMatrix(studyPlanId);
  const markMutation = useMarkAlignmentCells(studyPlanId);
  const updateScaleMutation = useUpdateAlignmentMarkScale(studyPlanId);
  const downloadMutation = useDownloadAlignmentMatrixPdf();

  const [pendingCells, setPendingCells] = useState<ReadonlySet<string>>(() => new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  const [scaleDialogOpen, setScaleDialogOpen] = useState(false);

  const handleOpenMatrix = useCallback(async () => {
    setActionError(null);
    try {
      await openMutation.mutateAsync({ studyPlanId });
    } catch (error) {
      setActionError(
        getAlignmentErrorMessage(error, 'No se pudo crear la matriz de alineamiento.'),
      );
    }
  }, [openMutation, studyPlanId]);

  const handleSaveScale = useCallback(
    async (markScale: readonly string[]) => {
      const matrixId = query.data?.matrix?.id;
      if (matrixId) {
        await updateScaleMutation.mutateAsync({
          matrixId,
          markScale: [...markScale],
        });
        return;
      }

      await openMutation.mutateAsync({
        studyPlanId,
        markScale: [...markScale],
      });
    },
    [openMutation, query.data?.matrix?.id, studyPlanId, updateScaleMutation],
  );

  const handleCellChange = useCallback(
    async (courseId: string, attributeId: string, mark: string | null) => {
      const matrixId = query.data?.matrix?.id;
      if (!matrixId) {
        return;
      }

      const key = `${courseId}::${attributeId}`;
      setActionError(null);
      setPendingCells((prev) => {
        const next = new Set(prev);
        next.add(key);
        return next;
      });

      try {
        await markMutation.mutateAsync({
          matrixId,
          changes: [{ courseId, attributeId, mark }],
        });
      } catch (error) {
        setActionError(getAlignmentErrorMessage(error, 'No se pudo actualizar la celda.'));
      } finally {
        setPendingCells((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [markMutation, query.data?.matrix?.id],
  );

  const handleDownloadPdf = useCallback(async () => {
    const matrixId = query.data?.matrix?.id;
    if (!matrixId) {
      return;
    }

    setActionError(null);
    try {
      const { blob, fileName } = await downloadMutation.mutateAsync(matrixId);
      saveBlobFile(blob, fileName);
    } catch (error) {
      setActionError(getAlignmentErrorMessage(error, 'No se pudo descargar el PDF del Anexo 8.'));
    }
  }, [downloadMutation, query.data?.matrix?.id]);

  const view = query.data;
  const editable = Boolean(
    canEdit && view?.matrix !== null && view?.studyPlan.status === 'CURRENT',
  );

  return (
    <div className="space-y-6" data-study-plan-id={studyPlanId}>
      <PageHeader
        title="Matriz de alineamiento (Anexo 8)"
        description="Relación entre los cursos del plan de estudios y los atributos del graduado."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/planes-estudio">
              <ArrowLeft className="mr-2 size-4" aria-hidden="true" />
              Volver a planes
            </Link>
          </Button>
        }
      />

      {query.isPending && <LoadingState message="Cargando matriz de alineamiento…" />}

      {query.isError && (
        <ErrorState
          message={getAlignmentErrorMessage(
            query.error,
            'No se pudo cargar la matriz de alineamiento.',
          )}
          onRetry={() => void query.refetch()}
        />
      )}

      {view && view.courses.length === 0 && (
        <EmptyState
          title="El plan de estudios aún no tiene cursos"
          description="Registra al menos un curso en el plan para gestionar la matriz de alineamiento."
          action={
            <Button asChild variant="outline" size="sm">
              <Link to="/planes-estudio/$planId/cursos" params={{ planId: studyPlanId }}>
                Ver cursos
              </Link>
            </Button>
          }
        />
      )}

      {view && view.courses.length > 0 && (
        <>
          <AlignmentMatrixToolbar
            view={view}
            isOpening={openMutation.isPending}
            isDownloading={downloadMutation.isPending}
            onOpenMatrix={() => void handleOpenMatrix()}
            onConfigureScale={() => setScaleDialogOpen(true)}
            onDownloadPdf={() => void handleDownloadPdf()}
          />

          {actionError && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              {actionError}
            </div>
          )}

          {view.matrix === null && (
            <p className="text-sm text-muted-foreground">
              La matriz de alineamiento aún no ha sido creada para este plan. Crea la matriz para
              comenzar a registrar marcas.
            </p>
          )}

          <AlignmentMatrixGrid
            view={view}
            editable={editable}
            pendingCells={pendingCells}
            onCellChange={(courseId, attributeId, mark) =>
              void handleCellChange(courseId, attributeId, mark)
            }
          />

          <MarkScaleDialog
            open={scaleDialogOpen}
            onOpenChange={setScaleDialogOpen}
            initialScale={view.matrix?.markScale ?? ['X']}
            busy={updateScaleMutation.isPending || openMutation.isPending}
            onSubmitScale={handleSaveScale}
          />
        </>
      )}
    </div>
  );
}
