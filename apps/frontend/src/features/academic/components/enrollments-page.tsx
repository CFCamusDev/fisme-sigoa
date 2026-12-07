import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Download, Upload, UserPlus } from 'lucide-react';
import type { EnrollmentDto, EnrollmentStatusDto, RegisterEnrollmentRequest } from '@sigoa/shared';
import { EmptyState, ErrorState, FormDialog, LoadingState, PageHeader } from '@/components/common';
import { Can } from '@/components/common/can';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useRestoreFocus } from '@/hooks/use-restore-focus';
import { saveBlobFile } from '@/lib/blob-download';
import {
  useChangeEnrollmentStatus,
  useEnrollmentImport,
  useEnrollments,
  useRegisterEnrollment,
} from '../hooks';
import { getEnrollmentErrorMessage } from '../lib/enrollment-error-message';
import { EnrollmentImportDialog } from './enrollment-import-dialog';
import { EnrollmentsTable } from './enrollments-table';
import { RegisterEnrollmentForm } from './register-enrollment-form';

const PAGE_SIZE = 20;

export interface EnrollmentsPageProps {
  readonly offeringId: string;
}

export function EnrollmentsPage({ offeringId }: EnrollmentsPageProps) {
  const [page, setPage] = useState(1);
  const [importOpen, setImportOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [pendingEnrollmentId, setPendingEnrollmentId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { remember, restore } = useRestoreFocus();

  const enrollmentsQuery = useEnrollments({
    courseOfferingId: offeringId,
    page,
    pageSize: PAGE_SIZE,
  });
  const registerMutation = useRegisterEnrollment();
  const changeStatusMutation = useChangeEnrollmentStatus();
  const { downloadTemplate } = useEnrollmentImport();

  const offering = enrollmentsQuery.data?.offering ?? null;
  const pageTitle = offering
    ? `Matrícula · ${offering.course.code} ${offering.course.name} (Grupo ${offering.group})`
    : 'Estudiantes y matrícula';
  const pageDescription = offering
    ? `Semestre ${offering.semester.code}${offering.teacher ? ` · Docente: ${offering.teacher.fullName}` : ' · Sin docente asignado'}.`
    : 'Gestiona los estudiantes matriculados, la importación desde Excel y el estado de matrícula del curso.';

  async function handleRegisterSubmit(payload: RegisterEnrollmentRequest) {
    setRegisterError(null);
    setStatusMessage(null);
    try {
      const created = await registerMutation.mutateAsync({
        courseOfferingId: offeringId,
        data: payload,
      });
      setPage(1);
      setStatusMessage(`${created.student.fullName} fue matriculado correctamente.`);
      setRegisterOpen(false);
    } catch (error) {
      setRegisterError(getEnrollmentErrorMessage(error));
    }
  }

  async function handleDownloadTemplate() {
    setActionError(null);
    try {
      const result = await downloadTemplate.mutateAsync();
      saveBlobFile(result.blob, result.fileName);
    } catch (error) {
      setActionError(getEnrollmentErrorMessage(error));
    }
  }

  async function handleChangeStatus(enrollment: EnrollmentDto, nextStatus: EnrollmentStatusDto) {
    setActionError(null);
    setStatusMessage(null);
    setPendingEnrollmentId(enrollment.id);
    try {
      await changeStatusMutation.mutateAsync({
        enrollmentId: enrollment.id,
        data: { status: nextStatus },
      });
      setStatusMessage(
        nextStatus === 'DISABLED'
          ? `${enrollment.student.fullName} fue marcado como inhabilitado.`
          : `${enrollment.student.fullName} fue habilitado nuevamente.`,
      );
    } catch (error) {
      setActionError(getEnrollmentErrorMessage(error));
    } finally {
      setPendingEnrollmentId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/cursos-semestre">
            <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
            Volver a cursos del semestre
          </Link>
        </Button>
      </div>

      <PageHeader
        title={pageTitle}
        description={pageDescription}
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
                Importar matrícula
              </Button>
            </Can>
            <Can permission="academico.editar">
              <Button
                type="button"
                onClick={(event) => {
                  remember(event.currentTarget);
                  setRegisterOpen(true);
                }}
              >
                <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                Registrar estudiante
              </Button>
            </Can>
          </div>
        }
      />

      {statusMessage && (
        <Alert role="status" aria-live="polite">
          <AlertDescription>{statusMessage}</AlertDescription>
        </Alert>
      )}

      {actionError && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      {enrollmentsQuery.isPending && <LoadingState label="Cargando estudiantes matriculados…" />}

      {enrollmentsQuery.isError && (
        <ErrorState
          message={getEnrollmentErrorMessage(enrollmentsQuery.error)}
          onRetry={() => void enrollmentsQuery.refetch()}
        />
      )}

      {enrollmentsQuery.isSuccess && enrollmentsQuery.data.items.length === 0 && (
        <EmptyState
          title="Aún no hay estudiantes matriculados en este curso"
          description="Registra un estudiante o importa la matrícula desde la plantilla Excel."
        />
      )}

      {enrollmentsQuery.isSuccess && enrollmentsQuery.data.items.length > 0 && (
        <EnrollmentsTable
          data={enrollmentsQuery.data}
          pendingEnrollmentId={pendingEnrollmentId}
          onPageChange={setPage}
          onChangeStatus={handleChangeStatus}
        />
      )}

      <EnrollmentImportDialog
        courseOfferingId={offeringId}
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={(count) => {
          setPage(1);
          setStatusMessage(`Se importaron ${count} estudiante(s) correctamente.`);
        }}
        onRestoreFocus={restore}
      />

      <FormDialog
        open={registerOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && registerMutation.isPending) {
            return;
          }
          setRegisterOpen(nextOpen);
          if (!nextOpen) {
            setRegisterError(null);
          }
        }}
        title="Registrar estudiante"
        description="Registra un estudiante en este curso. Si el código ya existe, se reutilizan sus datos."
        onRestoreFocus={restore}
      >
        <RegisterEnrollmentForm
          isSubmitting={registerMutation.isPending}
          serverError={registerError}
          onCancel={() => setRegisterOpen(false)}
          onSubmit={handleRegisterSubmit}
        />
      </FormDialog>
    </div>
  );
}
