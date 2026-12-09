import { useId, useState, type ChangeEvent } from 'react';
import {
  COURSE_IMPORT_MAX_FILE_BYTES,
  COURSE_IMPORT_XLSX_MIME,
  type ImportCoursesResponse,
} from '@sigoa/shared';
import { CheckCircle2, Download, Upload } from 'lucide-react';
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
import { saveBlobFile } from '@/lib/blob-download';
import { useCourseImport } from '../hooks';
import { getCourseErrorMessage } from '../lib/course-error-message';
import { CourseImportPreviewTable } from './course-import-preview-table';

export interface CourseImportDialogProps {
  readonly studyPlanId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onImported?: (importedCount: number) => void;
  readonly onRestoreFocus?: () => void;
}

export function CourseImportDialog({
  studyPlanId,
  open,
  onOpenChange,
  onImported,
  onRestoreFocus,
}: CourseImportDialogProps) {
  const fileInputId = useId();
  const onlyErrorsId = useId();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<ImportCoursesResponse | null>(null);
  const [confirmResult, setConfirmResult] = useState<ImportCoursesResponse | null>(null);
  const [showOnlyErrors, setShowOnlyErrors] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { preview, confirm, downloadTemplate } = useCourseImport();
  const isBusy = preview.isPending || confirm.isPending;

  function resetState() {
    setSelectedFile(null);
    setPreviewData(null);
    setConfirmResult(null);
    setShowOnlyErrors(false);
    setErrorMessage(null);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && isBusy) {
      return;
    }
    if (!nextOpen) {
      resetState();
    }
    onOpenChange(nextOpen);
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setErrorMessage(null);
    setPreviewData(null);
    setConfirmResult(null);

    if (!file) {
      setSelectedFile(null);
      return;
    }

    const isXlsxName = file.name.toLowerCase().endsWith('.xlsx');
    const isXlsxMime = file.type === '' || file.type === COURSE_IMPORT_XLSX_MIME;
    if (!isXlsxName && !isXlsxMime) {
      setSelectedFile(null);
      setErrorMessage('Selecciona un archivo Excel en formato .xlsx.');
      return;
    }

    if (file.size === 0 || file.size > COURSE_IMPORT_MAX_FILE_BYTES) {
      setSelectedFile(null);
      setErrorMessage('El archivo Excel está vacío o supera el límite de 2 MiB.');
      return;
    }

    setSelectedFile(file);
    try {
      const response = await preview.mutateAsync({ studyPlanId, file });
      setPreviewData(response);
    } catch (error) {
      setErrorMessage(getCourseErrorMessage(error));
    }
  }

  async function handleConfirm() {
    if (!selectedFile || !previewData || previewData.validCount === 0 || confirm.isPending) {
      return;
    }

    setErrorMessage(null);
    try {
      const response = await confirm.mutateAsync({ studyPlanId, file: selectedFile });
      setConfirmResult(response);
      onImported?.(response.importedCount);
    } catch (error) {
      setErrorMessage(getCourseErrorMessage(error));
    }
  }

  async function handleDownloadTemplate() {
    setErrorMessage(null);
    try {
      const result = await downloadTemplate.mutateAsync();
      saveBlobFile(result.blob, result.fileName);
    } catch (error) {
      setErrorMessage(getCourseErrorMessage(error));
    }
  }

  const visibleRows = previewData
    ? showOnlyErrors
      ? previewData.rows.filter((row) => row.status === 'INVALID')
      : previewData.rows
    : [];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="max-w-3xl bg-card text-card-foreground"
        onCloseAutoFocus={(event) => {
          if (onRestoreFocus) {
            event.preventDefault();
            onRestoreFocus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Importar cursos desde Excel</DialogTitle>
          <DialogDescription>
            Sube la plantilla (.xlsx) con las columnas Ciclo, Código, Nombre y Créditos para
            previsualizar y validar antes de guardar.
          </DialogDescription>
        </DialogHeader>

        {errorMessage && (
          <Alert variant="danger">
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        {confirmResult ? (
          <div className="space-y-4 rounded-md border border-border bg-card p-4 text-card-foreground">
            <div className="flex items-center gap-2 text-success">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="font-medium">
                {`${confirmResult.importedCount} curso(s) importados correctamente.`}
              </p>
            </div>
            {confirmResult.invalidCount > 0 && (
              <p className="text-sm text-muted-foreground">
                {`${confirmResult.invalidCount} fila(s) con error fueron rechazadas y no se guardaron.`}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 rounded-md border border-border bg-card p-4">
              <div className="space-y-2">
                <Label htmlFor={fileInputId}>Archivo Excel (.xlsx)</Label>
                <input
                  id={fileInputId}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  disabled={isBusy}
                  onChange={handleFileChange}
                  className="block text-sm text-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-card file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-foreground"
                />
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={downloadTemplate.isPending || isBusy}
                onClick={handleDownloadTemplate}
              >
                <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                {downloadTemplate.isPending ? 'Descargando…' : 'Descargar plantilla'}
              </Button>
            </div>

            {preview.isPending && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Upload className="h-4 w-4 animate-pulse" aria-hidden="true" />
                <span>Analizando archivo Excel…</span>
              </p>
            )}

            {previewData && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">
                    {`Vista previa: ${previewData.validCount} válida(s) · ${previewData.invalidCount} con error`}
                  </p>
                  <label
                    htmlFor={onlyErrorsId}
                    className="flex cursor-pointer items-center gap-2 text-sm text-foreground"
                  >
                    <input
                      id={onlyErrorsId}
                      type="checkbox"
                      checked={showOnlyErrors}
                      onChange={(event) => setShowOnlyErrors(event.target.checked)}
                      className="h-4 w-4 rounded border-border accent-primary"
                    />
                    <span>Mostrar solo filas con errores</span>
                  </label>
                </div>

                <CourseImportPreviewTable rows={visibleRows} />
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {confirmResult ? (
            <Button type="button" onClick={() => handleOpenChange(false)}>
              Cerrar
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={isBusy}
                onClick={() => handleOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={!previewData || previewData.validCount === 0 || isBusy}
                onClick={handleConfirm}
              >
                {confirm.isPending ? 'Importando…' : 'Confirmar importación'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
