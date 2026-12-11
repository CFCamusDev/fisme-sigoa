import { useId, useState } from 'react';
import { BookOpen, Plus } from 'lucide-react';
import type {
  AssignTeacherRequest,
  CourseOfferingDto,
  OpenCourseOfferingRequest,
} from '@sigoa/shared';
import { EmptyState, ErrorState, FormDialog, LoadingState, PageHeader } from '@/components/common';
import { BlockedHint } from '@/components/common/blocked-hint';
import { Can } from '@/components/common/can';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useSemesters } from '@/features/parameters';
import { usePermission } from '@/hooks/use-permission';
import { useRestoreFocus } from '@/hooks/use-restore-focus';
import {
  useAssignableTeachers,
  useAssignCourseOfferingTeacher,
  useCourseOfferings,
  useCourses,
  useOpenCourseOffering,
  useStudyPlans,
} from '../hooks';
import { getCourseOfferingErrorMessage } from '../lib/course-offering-error-message';
import { AssignTeacherForm } from './assign-teacher-form';
import { CourseOfferingsTable } from './course-offerings-table';
import { OpenCourseOfferingForm } from './open-course-offering-form';
import { FlowTourButton, tourAnchor } from '@/features/onboarding';

const PAGE_SIZE = 20;

export function CourseOfferingsPage() {
  const semesterSelectId = useId();
  const [selectedSemesterId, setSelectedSemesterId] = useState<string>('');
  const [page, setPage] = useState(1);
  const [openDialog, setOpenDialog] = useState(false);
  const [assignTarget, setAssignTarget] = useState<CourseOfferingDto | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const { remember, restore } = useRestoreFocus();

  const { allowed: canEdit } = usePermission('academico.editar');
  const semestersQuery = useSemesters();
  const semesters = semestersQuery.data?.items ?? [];
  const activeSemesterId =
    selectedSemesterId && semesters.some((s) => s.id === selectedSemesterId)
      ? selectedSemesterId
      : (semesters[0]?.id ?? '');
  const activeSemester = semesters.find((s) => s.id === activeSemesterId);

  const offeringsQuery = useCourseOfferings({
    semesterId: activeSemesterId,
    page,
    pageSize: PAGE_SIZE,
  });

  const studyPlansQuery = useStudyPlans({ page: 1, pageSize: 50 });
  const currentPlan = studyPlansQuery.data?.items.find((plan) => plan.status === 'CURRENT') ?? null;

  const coursesQuery = useCourses({
    studyPlanId: currentPlan?.id ?? '',
    page: 1,
    pageSize: 100,
  });

  const teachersQuery = useAssignableTeachers({ page: 1, pageSize: 100 }, { enabled: canEdit });
  const openMutation = useOpenCourseOffering();
  const assignMutation = useAssignCourseOfferingTeacher();

  async function handleOpenSubmit(payload: OpenCourseOfferingRequest) {
    setOpenError(null);
    try {
      await openMutation.mutateAsync(payload);
      setPage(1);
      setStatusMessage('Curso abierto en el semestre correctamente.');
      setOpenDialog(false);
    } catch (error) {
      setOpenError(getCourseOfferingErrorMessage(error));
    }
  }

  async function handleAssignSubmit(payload: AssignTeacherRequest) {
    if (!assignTarget) return;
    setAssignError(null);
    try {
      await assignMutation.mutateAsync({
        courseOfferingId: assignTarget.id,
        data: payload,
      });
      setStatusMessage('Docente asignado correctamente.');
      setAssignTarget(null);
    } catch (error) {
      setAssignError(getCourseOfferingErrorMessage(error));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cursos del semestre"
        description="Abre cursos del plan vigente en un semestre y asigna al docente responsable."
        actions={
          <>
            <FlowTourButton screen="/cursos-semestre" />
            <Can permission="academico.editar">
              <Button
                type="button"
                disabled={!activeSemesterId}
                onClick={(event) => {
                  remember(event.currentTarget);
                  setOpenError(null);
                  setOpenDialog(true);
                }}
              >
                <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                Abrir curso
              </Button>
            </Can>
          </>
        }
      />

      {statusMessage && (
        <Alert variant="success">
          <AlertDescription>{statusMessage}</AlertDescription>
        </Alert>
      )}

      {semestersQuery.isPending ? (
        <LoadingState message="Cargando semestres..." />
      ) : semestersQuery.isError ? (
        <ErrorState
          title="No se pudieron cargar los semestres"
          message={getCourseOfferingErrorMessage(semestersQuery.error)}
          onRetry={() => {
            void semestersQuery.refetch();
          }}
        />
      ) : semesters.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" aria-hidden="true" />}
          title="Aún no hay semestres registrados"
          description="Registra primero un semestre en Configuración para poder abrir cursos."
          action={
            <BlockedHint
              reason="Para abrir cursos hace falta al menos un semestre."
              action={{
                to: '/configuracion/semestres',
                label: 'Ir a Semestres',
                permission: 'parametro.editar',
              }}
              askTo="al Administrador"
            />
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground">
            <div className="w-full max-w-xs space-y-2">
              <Label htmlFor={semesterSelectId}>Semestre</Label>
              <Select
                id={semesterSelectId}
                value={activeSemesterId}
                onChange={(event) => {
                  setSelectedSemesterId(event.target.value);
                  setPage(1);
                }}
              >
                {semesters.map((semester) => (
                  <option key={semester.id} value={semester.id}>
                    {semester.code}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {offeringsQuery.isPending ? (
            <LoadingState message="Cargando cursos abiertos..." />
          ) : offeringsQuery.isError ? (
            <ErrorState
              title="No se pudieron cargar los cursos del semestre"
              message={getCourseOfferingErrorMessage(offeringsQuery.error)}
              onRetry={() => {
                void offeringsQuery.refetch();
              }}
            />
          ) : offeringsQuery.data.items.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-6 w-6" aria-hidden="true" />}
              title="Aún no hay cursos abiertos en este semestre"
              description="Abre un curso del plan de estudios vigente para empezar a asignar docentes."
            />
          ) : (
            <div {...tourAnchor('offerings-list')}>
              <CourseOfferingsTable
                data={offeringsQuery.data}
                semesterCode={activeSemester?.code}
                onPageChange={setPage}
                onAssignTeacher={(offering) => {
                  remember(
                    document.activeElement instanceof HTMLElement ? document.activeElement : null,
                  );
                  setAssignError(null);
                  setAssignTarget(offering);
                }}
              />
            </div>
          )}
        </>
      )}

      <FormDialog
        open={openDialog}
        onOpenChange={(nextOpen) => {
          setOpenDialog(nextOpen);
          if (!nextOpen) {
            setOpenError(null);
            restore();
          }
        }}
        title="Abrir curso en el semestre"
        description={
          activeSemester
            ? `Semestre seleccionado: ${activeSemester.code}.`
            : 'Selecciona un curso del plan vigente y opcionalmente su docente.'
        }
      >
        <OpenCourseOfferingForm
          semesterId={activeSemesterId}
          courses={coursesQuery.data?.items ?? []}
          coursesTotal={coursesQuery.data?.total ?? 0}
          hasCurrentStudyPlan={Boolean(currentPlan)}
          teachers={teachersQuery.data?.items ?? []}
          isSubmitting={openMutation.isPending}
          serverError={openError}
          onCancel={() => {
            setOpenDialog(false);
            restore();
          }}
          onSubmit={handleOpenSubmit}
        />
      </FormDialog>

      <FormDialog
        open={Boolean(assignTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setAssignTarget(null);
            setAssignError(null);
            restore();
          }
        }}
        title={assignTarget?.teacher ? 'Cambiar docente' : 'Asignar docente'}
        description="Selecciona un docente activo con rol Docente para este curso del semestre."
      >
        {assignTarget && (
          <AssignTeacherForm
            offering={assignTarget}
            teachers={teachersQuery.data?.items ?? []}
            isSubmitting={assignMutation.isPending}
            serverError={assignError}
            onCancel={() => {
              setAssignTarget(null);
              restore();
            }}
            onSubmit={handleAssignSubmit}
          />
        )}
      </FormDialog>
    </div>
  );
}
