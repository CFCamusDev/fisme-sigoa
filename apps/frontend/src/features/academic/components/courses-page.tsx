import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Download, Plus, Upload } from 'lucide-react';
import type { RegisterCourseRequest } from '@sigoa/shared';
import { EmptyState, ErrorState, FormDialog, LoadingState, PageHeader } from '@/components/common';
import { Can } from '@/components/common/can';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { useRestoreFocus } from '@/hooks/use-restore-focus';
import { saveBlobFile } from '@/lib/blob-download';
import { useCourseImport, useCourses, useRegisterCourse, useStudyPlans } from '../hooks';
import { getCourseErrorMessage } from '../lib/course-error-message';
import { CourseForm } from './course-form';
import { CourseImportDialog } from './course-import-dialog';
import { CoursesTable } from './courses-table';

const PAGE_SIZE = 20;

export interface CoursesPageProps {
  readonly studyPlanId: string;
}

export function CoursesPage({ studyPlanId }: CoursesPageProps) {
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const { remember, restore } = useRestoreFocus();

  const plansQuery = useStudyPlans({ page: 1, pageSize: 50 });
  const coursesQuery = useCourses({ studyPlanId, page, pageSize: PAGE_SIZE });
  const registerMutation = useRegisterCourse();
  const { downloadTemplate } = useCourseImport();

  const studyPlan = plansQuery.data?.items.find((item) => item.id === studyPlanId) ?? null;

  const pageTitle = studyPlan
    ? `Cursos · Currículo ${studyPlan.curriculumNumber} (Versión ${studyPlan.version})`
    : 'Cursos del plan de estudios';

  async function handleRegisterSubmit(payload: RegisterCourseRequest) {
    setRegisterError(null);
    try {
      await registerMutation.mutateAsync({ studyPlanId, data: payload });
      setPage(1);
      setStatusMessage('Curso registrado correctamente.');
      setCreateOpen(false);
    } catch (error) {
      setRegisterError(getCourseErrorMessage(error));
    }
  }

  async function handleDownloadTemplate() {
    setTemplateError(null);
    try {
      const result = await downloadTemplate.mutateAsync();
      saveBlobFile(result.blob, result.fileName);
    } catch (error) {
      setTemplateError(getCourseErrorMessage(error));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/planes-estudio">
            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
            Volver a planes
          </Link>
        </Button>
        {studyPlan && <StatusBadge status={studyPlan.status} />}
      </div>

      <PageHeader
        title={pageTitle}
        description="Registra o importa desde Excel los cursos pertenecientes a este plan de estudios."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Can permission="academico.importar">
              <Button
                type="button"
                variant="outline"
                disabled={downloadTemplate.isPending}
                onClick={handleDownloadTemplate}
              >
                <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                {downloadTemplate.isPending ? 'Descargando…' : 'Descargar plantilla'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={(event) => {
                  remember(event.currentTarget);
                  setImportOpen(true);
                }}
              >
                <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
                Importar cursos
              </Button>
            </Can>
            <Can permission="academico.editar">
              <Button
                type="button"
                onClick={(event) => {
                  remember(event.currentTarget);
                  setRegisterError(null);
                  setCreateOpen(true);
                }}
              >
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Registrar curso
              </Button>
            </Can>
          </div>
        }
      />

      <div role="status" aria-live="polite" className="sr-only">
        {statusMessage ?? ''}
      </div>

      {templateError && (
        <ErrorState
          title="No pudimos descargar la plantilla"
          message={templateError}
          onRetry={handleDownloadTemplate}
        />
      )}

      {coursesQuery.isLoading ? (
        <LoadingState message="Cargando cursos del plan…" />
      ) : coursesQuery.isError ? (
        <ErrorState
          title="No pudimos cargar los cursos"
          message={getCourseErrorMessage(coursesQuery.error)}
          onRetry={() => {
            void coursesQuery.refetch();
          }}
        />
      ) : !coursesQuery.data || coursesQuery.data.total === 0 ? (
        <EmptyState
          title="Este plan aún no tiene cursos"
          description="Registra un curso manualmente o importa la malla desde una plantilla Excel."
          action={
            <Can permission="academico.editar">
              <Button
                type="button"
                onClick={(event) => {
                  remember(event.currentTarget);
                  setRegisterError(null);
                  setCreateOpen(true);
                }}
              >
                Registrar curso
              </Button>
            </Can>
          }
        />
      ) : (
        <CoursesTable data={coursesQuery.data} onPageChange={setPage} />
      )}

      <FormDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) {
            setRegisterError(null);
          }
        }}
        title="Registrar curso"
        description="Ingresa el ciclo, código, nombre y créditos del curso."
        busy={registerMutation.isPending}
        onRestoreFocus={restore}
      >
        <CourseForm
          isSubmitting={registerMutation.isPending}
          serverError={registerError}
          onCancel={() => setCreateOpen(false)}
          onSubmit={handleRegisterSubmit}
        />
      </FormDialog>

      <CourseImportDialog
        studyPlanId={studyPlanId}
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={(count) => {
          setPage(1);
          setStatusMessage(`${count} curso(s) importados correctamente.`);
        }}
        onRestoreFocus={restore}
      />
    </div>
  );
}
