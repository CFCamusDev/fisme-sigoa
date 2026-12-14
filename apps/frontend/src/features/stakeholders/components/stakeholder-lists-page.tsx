import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Copy, FileDown, FileSpreadsheet, UserPlus } from 'lucide-react';
import type {
  ConfirmStakeholderImportResponse,
  CopyStakeholderListResponse,
  CopyStakeholderListSkippedItem,
  StakeholderListDto,
  StakeholderListTypeValue,
} from '@sigoa/shared';
import { Can } from '@/components/common/can';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { FormDialog } from '@/components/common/form-dialog';
import { FormSheet } from '@/components/common/form-sheet';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/hooks/use-permission';
import { useRestoreFocus } from '@/hooks/use-restore-focus';
import { saveBlobFile } from '@/lib/blob-download';
import { useDownloadStakeholderListPdf } from '../hooks/use-download-stakeholder-list-pdf';
import { useStakeholderLists } from '../hooks/use-stakeholder-lists';
import { getStakeholderListErrorMessage } from '../lib/stakeholder-list-error-message';
import { STAKEHOLDER_LIST_TYPE_LABELS } from '../lib/stakeholder-list-labels';
import { CopyStakeholderListForm } from './copy-stakeholder-list-form';
import { CreateStakeholderListForm } from './create-stakeholder-list-form';
import { StakeholderImportResult } from './stakeholder-import-result';
import { StakeholderImportWizard } from './stakeholder-import-wizard';
import {
  StakeholderListFilters,
  type StakeholderListFiltersValue,
} from './stakeholder-list-filters';
import { StakeholderListMemberPicker } from './stakeholder-list-member-picker';
import { StakeholderListMembersTable } from './stakeholder-list-members-table';

type ActivePanel = 'none' | 'create' | 'picker' | 'copy' | 'import';

const numberFormatter = new Intl.NumberFormat('es-PE');

export function StakeholderListsPage() {
  const { allowed: canEditStakeholder, isLoading: isPermLoading } = usePermission(
    'constituyente.editar',
    'GLOBAL',
  );
  const [filters, setFilters] = useState<StakeholderListFiltersValue>({
    type: 'EMPLOYER' as StakeholderListTypeValue,
    year: new Date().getFullYear(),
  });
  const [activePanel, setActivePanel] = useState<ActivePanel>('none');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [skippedItems, setSkippedItems] = useState<readonly CopyStakeholderListSkippedItem[]>([]);
  const [importResult, setImportResult] = useState<ConfirmStakeholderImportResponse | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const successAlertRef = useRef<HTMLDivElement>(null);
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const submittedImportRef = useRef(false);
  const { remember: rememberFocus, restore: restoreFocus } = useRestoreFocus();

  const query = useStakeholderLists({
    type: filters.type,
    year: filters.year,
    includeMembers: true,
  });
  const downloadPdfMutation = useDownloadStakeholderListPdf();

  useEffect(() => {
    if ((successMessage || importResult) && activePanel !== 'picker') {
      successAlertRef.current?.focus();
    }
  }, [successMessage, importResult, activePanel]);

  const list: StakeholderListDto | null = query.data?.items[0] ?? null;
  const members = list?.members ?? [];

  function handleApplyFilters(next: StakeholderListFiltersValue) {
    setFilters(next);
    setActivePanel('none');
    setSuccessMessage(null);
    setSkippedItems([]);
    setImportResult(null);
    setPdfError(null);
  }

  async function handleDownloadPdf(targetList: StakeholderListDto) {
    if (downloadPdfMutation.isPending) {
      return;
    }
    setPdfError(null);
    try {
      const result = await downloadPdfMutation.mutateAsync({
        listId: targetList.id,
        fallbackFileName: `fo-03-${targetList.year}.pdf`,
      });
      saveBlobFile(result.blob, result.fileName);
    } catch (error) {
      setPdfError(getStakeholderListErrorMessage(error, 'pdf-download'));
    }
  }

  function handleCreated(created: StakeholderListDto) {
    setActivePanel('none');
    setSkippedItems([]);
    setImportResult(null);
    setSuccessMessage(
      `Lista de ${STAKEHOLDER_LIST_TYPE_LABELS[created.type]} ${created.year} creada correctamente.`,
    );
  }

  function handleCopied(response: CopyStakeholderListResponse) {
    setActivePanel('none');
    setFilters({ type: response.list.type, year: response.list.year });
    setSkippedItems(response.skipped);
    setImportResult(null);
    setSuccessMessage(
      `Se copiaron ${numberFormatter.format(response.list.memberCount)} miembros a la lista ${response.list.year}.`,
    );
  }

  function handleImported(result: ConfirmStakeholderImportResponse) {
    submittedImportRef.current = true;
    setActivePanel('none');
    setSkippedItems([]);
    setSuccessMessage(null);
    setImportResult(result);
  }

  function handleCancelImport() {
    setActivePanel('none');
  }

  return (
    <section className="space-y-6 bg-background text-foreground">
      <PageHeader
        title="Listas del Anexo 3"
        description="Conformación de listas de constituyentes por tipo y año según el procedimiento del programa."
      />

      <StakeholderListFilters value={filters} onApply={handleApplyFilters} />

      {successMessage ? (
        <Alert ref={successAlertRef} variant="success" role="status" tabIndex={-1}>
          <CheckCircle2 className="size-4" aria-hidden="true" />
          <AlertTitle>{successMessage}</AlertTitle>
          {skippedItems.length > 0 ? (
            <AlertDescription>
              <p className="mt-1">
                Se omitieron {numberFormatter.format(skippedItems.length)} constituyentes al copiar:
              </p>
              <ul className="mt-1 list-disc pl-5">
                {skippedItems.map((item) => (
                  <li key={item.stakeholderId}>
                    {item.fullName} — {item.reason === 'VOIDED' ? 'Anulado' : 'Registro incompleto'}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      {importResult ? (
        <StakeholderImportResult result={importResult} alertRef={successAlertRef} />
      ) : null}

      {query.isLoading ? <LoadingState message="Cargando lista del Anexo 3…" /> : null}

      {query.isError ? (
        <ErrorState
          title={query.error.status === 403 ? 'Acceso denegado' : undefined}
          message={getStakeholderListErrorMessage(query.error)}
          onRetry={query.error.status === 403 ? undefined : () => void query.refetch()}
        />
      ) : null}

      {!query.isLoading && !query.isError && !list ? (
        <div className="space-y-4">
          <EmptyState
            title={`No existe lista de ${STAKEHOLDER_LIST_TYPE_LABELS[filters.type]} para ${filters.year}`}
            description={
              !isPermLoading && canEditStakeholder
                ? 'Crea la lista para empezar a incorporar constituyentes del registro maestro.'
                : undefined
            }
            action={
              <Can permission="constituyente.editar">
                <Button
                  type="button"
                  onClick={(event) => {
                    rememberFocus(event.currentTarget);
                    setActivePanel('create');
                  }}
                >
                  Crear lista
                </Button>
              </Can>
            }
          />
          <FormDialog
            open={activePanel === 'create'}
            onOpenChange={(open) => {
              if (!open) {
                setActivePanel('none');
              }
            }}
            title={`Crear lista de ${STAKEHOLDER_LIST_TYPE_LABELS[filters.type]} ${filters.year}`}
            description="Completa los datos opcionales de cabecera del Anexo 3 para habilitar la lista."
            size="md"
            onRestoreFocus={restoreFocus}
          >
            {activePanel === 'create' ? (
              <CreateStakeholderListForm
                type={filters.type}
                year={filters.year}
                inDialog
                onCancel={() => setActivePanel('none')}
                onCreated={handleCreated}
              />
            ) : null}
          </FormDialog>
        </div>
      ) : null}

      {!query.isLoading && !query.isError && list ? (
        <div className="space-y-4">
          <div className="space-y-4 rounded-lg border border-border bg-card p-6 text-card-foreground">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">
                  {STAKEHOLDER_LIST_TYPE_LABELS[list.type]} — {list.year}
                </h2>
                <p className="text-sm text-muted-foreground">
                  Total de miembros: {numberFormatter.format(list.memberCount)}
                  {list.studyPlanNumber ? ` · Plan: ${list.studyPlanNumber}` : ''}
                  {list.version ? ` · Versión: ${list.version}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Can permission="constituyente.editar">
                  <Button
                    type="button"
                    onClick={(event) => {
                      rememberFocus(event.currentTarget);
                      setActivePanel((current) => (current === 'picker' ? 'none' : 'picker'));
                    }}
                  >
                    <UserPlus className="mr-2 size-4" aria-hidden="true" />
                    Agregar constituyentes
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={(event) => {
                      rememberFocus(event.currentTarget);
                      setActivePanel((current) => (current === 'copy' ? 'none' : 'copy'));
                    }}
                  >
                    <Copy className="mr-2 size-4" aria-hidden="true" />
                    Copiar para nuevo año
                  </Button>
                </Can>
                <Can permission="constituyente.importar">
                  <Button
                    ref={importButtonRef}
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setActivePanel((current) => (current === 'import' ? 'none' : 'import'))
                    }
                  >
                    <FileSpreadsheet className="mr-2 size-4" aria-hidden="true" />
                    Importar desde Excel
                  </Button>
                </Can>
                <Can permission="documento.descargar">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={downloadPdfMutation.isPending || members.length === 0}
                    aria-busy={downloadPdfMutation.isPending}
                    aria-describedby={members.length === 0 ? 'pdf-empty-list-reason' : undefined}
                    onClick={() => void handleDownloadPdf(list)}
                  >
                    <FileDown className="mr-2 size-4" aria-hidden="true" />
                    {downloadPdfMutation.isPending ? 'Generando PDF…' : 'Descargar PDF'}
                  </Button>
                </Can>
              </div>
            </div>

            {members.length === 0 ? (
              <p id="pdf-empty-list-reason" className="text-xs text-muted-foreground">
                Agrega al menos un miembro para descargar el PDF.
              </p>
            ) : null}

            {pdfError ? (
              <Alert variant="danger" role="alert">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertTitle>No se pudo descargar el PDF</AlertTitle>
                <AlertDescription>{pdfError}</AlertDescription>
              </Alert>
            ) : null}

            {members.length === 0 ? (
              <div>
                <EmptyState
                  title="La lista aún no tiene miembros"
                  description={
                    !isPermLoading && canEditStakeholder
                      ? 'Usa el botón «Agregar constituyentes» para seleccionar personas o instituciones del registro maestro.'
                      : undefined
                  }
                />
              </div>
            ) : null}
          </div>

          <FormSheet
            open={activePanel === 'picker'}
            onOpenChange={(open) => {
              if (!open) {
                setActivePanel('none');
              }
            }}
            title="Agregar constituyentes del registro maestro"
            description={`Lista de ${STAKEHOLDER_LIST_TYPE_LABELS[list.type]} ${list.year}. ${
              list.type === 'EMPLOYER'
                ? 'Solo se muestran instituciones activas del registro maestro.'
                : 'Solo se muestran constituyentes activos.'
            }`}
            size="md"
            onRestoreFocus={restoreFocus}
          >
            {activePanel === 'picker' ? (
              <StakeholderListMemberPicker
                list={list}
                inPanel
                onMemberAdded={(added) => {
                  setSkippedItems([]);
                  setSuccessMessage(`Se agregó "${added.fullName}" a la lista.`);
                }}
                onClose={() => setActivePanel('none')}
              />
            ) : null}
          </FormSheet>

          <FormSheet
            open={activePanel === 'copy'}
            onOpenChange={(open) => {
              if (!open) {
                setActivePanel('none');
              }
            }}
            title={`Copiar lista de ${STAKEHOLDER_LIST_TYPE_LABELS[list.type]} ${list.year}`}
            description="Se creará una nueva lista para el año destino con los miembros activos y completos del registro maestro."
            size="sm"
            onRestoreFocus={restoreFocus}
          >
            {activePanel === 'copy' ? (
              <CopyStakeholderListForm
                sourceList={list}
                inPanel
                onCopied={handleCopied}
                onCancel={() => setActivePanel('none')}
              />
            ) : null}
          </FormSheet>

          <FormDialog
            open={activePanel === 'import'}
            onOpenChange={(open) => {
              if (!open) {
                handleCancelImport();
              }
            }}
            title={`Importar constituyentes desde Excel — ${STAKEHOLDER_LIST_TYPE_LABELS[list.type]} ${list.year}`}
            description="Descarga la plantilla oficial, llénala con tus registros (máximo 500 filas y 2 MiB) y revisa la vista previa antes de confirmar."
            size="lg"
            onRestoreFocus={() => {
              if (submittedImportRef.current) {
                submittedImportRef.current = false;
                return;
              }
              importButtonRef.current?.focus();
            }}
          >
            {activePanel === 'import' ? (
              <StakeholderImportWizard
                list={list}
                inDialog
                onImported={handleImported}
                onCancel={handleCancelImport}
              />
            ) : null}
          </FormDialog>

          {members.length > 0 ? (
            <StakeholderListMembersTable
              listId={list.id}
              type={list.type}
              year={list.year}
              members={members}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
