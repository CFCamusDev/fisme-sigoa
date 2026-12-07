import { useId, useState, type ChangeEvent } from 'react';
import {
  ENROLLMENT_IMPORT_MAX_FILE_BYTES,
  ENROLLMENT_IMPORT_XLSX_MIME,
  type ImportEnrollmentResponseDto,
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
import { useEnrollmentImport } from '../hooks';
import { getEnrollmentErrorMessage } from '../lib/enrollment-error-message';
import { EnrollmentImportPreviewTable } from './enrollment-import-preview-table';

export interface EnrollmentImportDialogProps {
  readonly courseOfferingId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onImported?: (importedCount: number) => void;
  readonly onRestoreFocus?: () => void;
}

export function EnrollmentImportDialog({
  courseOfferingId,
  open,
  onOpenChange,
  onImported,
  onRestoreFocus,
}: EnrollmentImportDialogProps) {
  const fileInputId = useId();
  const onlyErrorsId = useId();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<ImportEnrollmentResponseDto | null>(null);
  const [confirmResult, setConfirmResult] = useState<ImportEnrollmentResponseDto | null>(null);
  const [showOnlyErrors, setShowOnlyErrors] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { preview, confirm, downloadTemplate } = useEnrollmentImport();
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
    const isXlsxMime = file.type === '' || file.type === ENROLLMENT_IMPORT_XLSX_MIME;
    if (!isXlsxName && !isXlsxMime) {
      setSelectedFile(null);
      setErrorMessage('Selecciona un archivo Excel en formato .xlsx.');
      return;
    }

    if (file.size === 0 || file.size > ENROLLMENT_IMPORT_MAX_FILE_BYTES) {
      setSelectedFile(null);
      setErrorMessage('El archivo Excel está vacío o supera el límite de 2 MiB.');
      return;
    }

    setSelectedFile(file);
    try {
      const response = await preview.mutateAsync({ courseOfferingId, file });
      setPreviewData(response);
    } catch (error) {
      setErrorMessage(getEnrollmentErrorMessage(error));
    }
  }

  async function handleDownloadTemplate() {
    setErrorMessage(null);
    try {
      const result = await downloadTemplate.mutateAsync();
      saveBlobFile(result.blob, result.fileName);
    } catch (error) {
      setErrorMessage(getEnrollmentErrorMessage(error));
    }
  }

  async function handleConfirm() {
    if (!selectedFile || isBusy) {
      return;
    }
    setErrorMessage(null);
    try {
      const response = await confirm.mutateAsync({ courseOfferingId, file: selectedFile });
      setConfirmResult(response);
      onImported?.(response.importedCount);
    } catch (error) {
      setErrorMessage(getEnrollmentErrorMessage(error));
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
        className="max-w-3xl"
        onCloseAutoFocus={(event) => {
          if (onRestoreFocus) {
            event.preventDefault();
            onRestoreFocus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Importar matrícula desde Excel</DialogTitle>
          <DialogDescription>
            Sube un archivo .xlsx con la plantilla oficial (Código, Apellidos y nombres, DNI,
            Correo). Los estudiantes existentes se reutilizan por código.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card p-3">
            <span className="text-sm text-muted-foreground">
              ¿Necesitas el formato? Descarga la plantilla oficial antes de cargar tus datos.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={downloadTemplate.isPending}
              onClick={handleDownloadTemplate}
            >
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              {downloadTemplate.isPending ? 'Descargando…' : 'Descargar plantilla'}
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor={fileInputId}>Archivo Excel (.xlsx, máx. 2 MiB)</Label>
            <input
              id={fileInputId}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={isBusy}
              onChange={(event) => void handleFileChange(event)}
              className="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1 file:text-xs file:font-medium file:text-primary-foreground"
            />
          </div>

          {preview.isPending && (
            <p className="text-sm text-muted-foreground" role="status" aria-live="polite">
              Analizando archivo Excel…
            </p>
          )}

          {errorMessage && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          {confirmResult && (
            <Alert role="status" aria-live="polite">
              <AlertDescription className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>
                  {`Se matricularon ${confirmResult.importedCount} estudiante(s) (${confirmResult.createdStudentsCount} nuevo(s), ${confirmResult.reusedStudentsCount} reutilizado(s)).`}
                </span>
              </AlertDescription>
            </Alert>
          )}

          {previewData && !confirmResult && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="font-medium text-foreground">
                    {`Válidas: ${previewData.validCount} (${previewData.createdStudentsCount} nuevo(s), ${previewData.reusedStudentsCount} existente(s))`}
                  </span>
                  <span
                    className={
                      previewData.invalidCount > 0
                        ? 'font-medium text-destructive'
                        : 'text-muted-foreground'
                    }
                  >
                    {`Con error: ${previewData.invalidCount}`}
                  </span>
                </div>
                {previewData.invalidCount > 0 && (
                  <label
                    htmlFor={onlyErrorsId}
                    className="inline-flex cursor-pointer items-center gap-2 text-foreground"
                  >
                    <input
                      id={onlyErrorsId}
                      type="checkbox"
                      checked={showOnlyErrors}
                      onChange={(event) => setShowOnlyErrors(event.target.checked)}
                      className="h-4 w-4 rounded border-input accent-primary"
                    />
                    <span>Mostrar solo errores</span>
                  </label>
                )}
              </div>

              <EnrollmentImportPreviewTable rows={visibleRows} />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            onClick={() => handleOpenChange(false)}
          >
            {confirmResult ? 'Cerrar' : 'Cancelar'}
          </Button>
          {!confirmResult && (
            <Button
              type="button"
              disabled={!previewData || previewData.validCount === 0 || isBusy}
              onClick={() => void handleConfirm()}
            >
              <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
              {confirm.isPending
                ? 'Importando…'
                : `Confirmar importación (${previewData?.validCount ?? 0})`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
