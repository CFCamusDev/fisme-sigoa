import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { RegisterStudyPlanRequest, StudyPlanDto } from '@sigoa/shared';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormDialog,
  LoadingState,
  PageHeader,
} from '@/components/common';
import { Can } from '@/components/common/can';
import { Button } from '@/components/ui/button';
import { useRestoreFocus } from '@/hooks/use-restore-focus';
import { useMarkStudyPlanCurrent, useRegisterStudyPlan, useStudyPlans } from '../hooks';
import { getStudyPlanErrorMessage } from '../lib/study-plan-error-message';
import { CurrentStudyPlanCard } from './current-study-plan-card';
import { StudyPlanForm } from './study-plan-form';
import { StudyPlansTable } from './study-plans-table';

const PAGE_SIZE = 10;

export function StudyPlansPage() {
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [pendingTarget, setPendingTarget] = useState<StudyPlanDto | null>(null);
  const [promoteError, setPromoteError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const { remember, restore } = useRestoreFocus();

  const plansQuery = useStudyPlans({ page, pageSize: PAGE_SIZE });
  const registerMutation = useRegisterStudyPlan();
  const markCurrentMutation = useMarkStudyPlanCurrent();

  const isRegistering = registerMutation.isPending;

  async function handleRegisterSubmit(payload: RegisterStudyPlanRequest) {
    setRegisterError(null);
    try {
      await registerMutation.mutateAsync(payload);
      setPage(1);
      setStatusMessage('Plan de estudios registrado correctamente.');
      setCreateOpen(false);
    } catch (error) {
      setRegisterError(getStudyPlanErrorMessage(error));
    }
  }

  async function handleConfirmMarkCurrent() {
    if (!pendingTarget) {
      return;
    }

    setPromoteError(null);
    try {
      await markCurrentMutation.mutateAsync(pendingTarget.id);
      setPage(1);
      setStatusMessage('Plan de estudios marcado como vigente.');
      setPendingTarget(null);
    } catch (error) {
      setPromoteError(getStudyPlanErrorMessage(error));
    }
  }

  const currentPlan = plansQuery.data?.items.find((plan) => plan.status === 'CURRENT') ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Planes de estudio"
        description="Registra las versiones de currículo y define cuál se encuentra vigente para el programa."
        actions={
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
              Registrar plan
            </Button>
          </Can>
        }
      />

      <div role="status" aria-live="polite" className="sr-only">
        {statusMessage ?? ''}
      </div>

      {plansQuery.isLoading ? (
        <LoadingState message="Cargando planes de estudio…" />
      ) : plansQuery.isError ? (
        <ErrorState
          title="No pudimos cargar los planes de estudio"
          message={getStudyPlanErrorMessage(plansQuery.error)}
          onRetry={() => {
            void plansQuery.refetch();
          }}
        />
      ) : !plansQuery.data || plansQuery.data.total === 0 ? (
        <EmptyState
          title="Aún no hay planes de estudio registrados"
          description="Registra el primer currículo para establecer el plan vigente del programa."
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
                Registrar plan
              </Button>
            </Can>
          }
        />
      ) : (
        <div className="space-y-6">
          {page === 1 && <CurrentStudyPlanCard plan={currentPlan} />}
          <StudyPlansTable
            data={plansQuery.data}
            isPromotingId={markCurrentMutation.isPending ? (pendingTarget?.id ?? null) : null}
            onPageChange={setPage}
            onRequestMarkCurrent={(plan) => {
              remember(
                document.activeElement instanceof HTMLElement ? document.activeElement : null,
              );
              setPromoteError(null);
              setPendingTarget(plan);
            }}
          />
        </div>
      )}

      <FormDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) {
            setRegisterError(null);
          }
        }}
        title="Registrar plan de estudios"
        description="Ingresa el número de currículo y versión del plan."
        busy={isRegistering}
        onRestoreFocus={restore}
      >
        <StudyPlanForm
          isSubmitting={isRegistering}
          serverError={registerError}
          onCancel={() => setCreateOpen(false)}
          onSubmit={handleRegisterSubmit}
        />
      </FormDialog>

      <ConfirmDialog
        open={pendingTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingTarget(null);
            setPromoteError(null);
          }
        }}
        title="Marcar como plan vigente"
        description={
          pendingTarget
            ? `¿Deseas marcar el currículo ${pendingTarget.curriculumNumber} (versión ${pendingTarget.version}) como plan vigente? El plan vigente actual pasará a histórico.`
            : ''
        }
        confirmLabel="Marcar como vigente"
        pendingLabel="Marcando…"
        isPending={markCurrentMutation.isPending}
        error={promoteError}
        onConfirm={handleConfirmMarkCurrent}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restore();
        }}
      />
    </div>
  );
}
