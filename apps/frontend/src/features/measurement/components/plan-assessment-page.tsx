import { useCallback, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type { SavePlanAssessmentItemsRequest, ValidationDetail } from '@sigoa/shared';
import { AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Can } from '@/components/common/can';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/hooks/use-permission';
import { ApiError } from '@/lib/api-error';
import {
  useApprovePlanAssessment,
  useOpenPlanAssessment,
  usePlanAssessment,
  useSavePlanAssessmentItems,
} from '../hooks';
import { getPlanAssessmentErrorMessage } from '../lib/plan-assessment-error-message';
import { PlanAssessmentApproveDialog } from './plan-assessment-approve-dialog';
import { PlanAssessmentAttributeForm } from './plan-assessment-attribute-form';
import { PlanAssessmentSummary } from './plan-assessment-summary';

export interface PlanAssessmentPageProps {
  readonly executionId: string;
}

export function PlanAssessmentPage({ executionId }: PlanAssessmentPageProps) {
  const { allowed: canEdit } = usePermission('plan_assessment.editar');
  const query = usePlanAssessment(executionId);
  const openMutation = useOpenPlanAssessment(executionId);
  const saveMutation = useSavePlanAssessmentItems(executionId);
  const approveMutation = useApprovePlanAssessment(executionId);

  const [actionError, setActionError] = useState<string | null>(null);
  const [savingAttributeId, setSavingAttributeId] = useState<string | null>(null);
  const [savedAttributeId, setSavedAttributeId] = useState<string | null>(null);
  const [attributeError, setAttributeError] = useState<{
    attributeId: string;
    message: string;
  } | null>(null);
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [approveError, setApproveError] = useState<{
    message: string;
    details: readonly ValidationDetail[];
  } | null>(null);

  const view = query.data;
  const plan = view?.plan ?? null;
  const executionFrozen =
    view?.execution.status === 'CLOSED' || view?.execution.status === 'VOIDED';
  const readOnly = !canEdit || executionFrozen || plan?.status !== 'DRAFT';

  const handleOpenPlan = useCallback(async () => {
    setActionError(null);
    try {
      await openMutation.mutateAsync({ executionId });
    } catch (error) {
      setActionError(getPlanAssessmentErrorMessage(error, 'No se pudo abrir el Plan Assessment.'));
    }
  }, [executionId, openMutation]);

  const handleSaveAttribute = useCallback(
    async (payload: SavePlanAssessmentItemsRequest) => {
      if (!plan) {
        return;
      }
      setAttributeError(null);
      setSavedAttributeId(null);
      setSavingAttributeId(payload.attributeId);
      try {
        await saveMutation.mutateAsync({
          planId: plan.id,
          body: payload,
        });
        setSavedAttributeId(payload.attributeId);
      } catch (error) {
        setAttributeError({
          attributeId: payload.attributeId,
          message: getPlanAssessmentErrorMessage(error, 'No se pudieron guardar las filas del AG.'),
        });
      } finally {
        setSavingAttributeId(null);
      }
    },
    [plan, saveMutation],
  );

  const handleConfirmApprove = useCallback(async () => {
    if (!plan) {
      return;
    }
    setApproveError(null);
    try {
      await approveMutation.mutateAsync(plan.id);
      setApproveDialogOpen(false);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        const details: readonly ValidationDetail[] = Array.isArray(error.details)
          ? (error.details as readonly ValidationDetail[])
          : [];
        if (details.length === 0 && error.message.toLowerCase().includes('borrador')) {
          setApproveDialogOpen(false);
          return;
        }
        setApproveError({
          message: getPlanAssessmentErrorMessage(error, 'No se pudo aprobar el Plan Assessment.'),
          details,
        });
        return;
      }
      setApproveError({
        message: getPlanAssessmentErrorMessage(error, 'No se pudo aprobar el Plan Assessment.'),
        details: [],
      });
    }
  }, [approveMutation, plan]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plan Assessment (Anexo 7)"
        description={
          view
            ? `Semestre ${view.semester.code} · Catálogo v${view.catalogVersion.number}`
            : 'Definición de medición directa e indirecta por atributo del graduado.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {plan ? (
              <StatusBadge
                status={plan.status}
                label={plan.status === 'APPROVED' ? 'Aprobado' : undefined}
              />
            ) : null}
            {plan?.status === 'DRAFT' && !executionFrozen ? (
              <Can permission="plan_assessment.aprobar">
                <Button
                  type="button"
                  onClick={() => {
                    setApproveError(null);
                    setApproveDialogOpen(true);
                  }}
                >
                  Aprobar plan
                </Button>
              </Can>
            ) : null}
            <Button variant="outline" asChild>
              <Link to="/ejecuciones/$executionId" params={{ executionId }}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                Volver al tablero
              </Link>
            </Button>
          </div>
        }
      />

      {actionError ? (
        <Alert variant="danger">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      {query.isPending ? (
        <LoadingState message="Cargando Plan Assessment…" />
      ) : query.isError ? (
        <ErrorState
          title="No se pudo cargar el Plan Assessment"
          message={getPlanAssessmentErrorMessage(
            query.error,
            'Error al consultar el Plan Assessment.',
          )}
          onRetry={() => void query.refetch()}
        />
      ) : !plan ? (
        <EmptyState
          title="Aún no se abrió el Plan Assessment"
          description={
            canEdit && !executionFrozen
              ? 'Abre el Plan Assessment en borrador para configurar las filas de medición por atributo del graduado.'
              : 'El Comité aún no ha abierto el Plan Assessment para esta ejecución.'
          }
          action={
            canEdit && !executionFrozen ? (
              <Can permission="plan_assessment.editar">
                <Button
                  type="button"
                  onClick={() => void handleOpenPlan()}
                  disabled={openMutation.isPending}
                >
                  {openMutation.isPending ? 'Abriendo…' : 'Abrir plan'}
                </Button>
              </Can>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {plan.status === 'APPROVED' ? (
            <Alert>
              <AlertDescription className="flex items-center gap-2">
                <StatusBadge status="APPROVED" label="Aprobado" />
                <span>
                  El Plan Assessment está aprobado y bloqueado para edición en este semestre.
                </span>
              </AlertDescription>
            </Alert>
          ) : null}

          <PlanAssessmentSummary attributes={view!.attributes} />

          <Accordion
            type="multiple"
            defaultValue={view!.attributes[0] ? [view!.attributes[0].id] : []}
            className="space-y-3"
          >
            {view!.attributes.map((attr) => {
              const isComplete = attr.weightSum === 100;
              return (
                <AccordionItem
                  key={attr.id}
                  value={attr.id}
                  className="rounded-lg border border-border bg-card px-4 text-card-foreground"
                >
                  <AccordionTrigger className="hover:no-underline">
                    <div className="flex flex-1 flex-wrap items-center justify-between gap-2 pr-2">
                      <span className="font-semibold text-foreground">
                        {attr.code} — {attr.name}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                          isComplete ? 'text-success' : 'text-danger'
                        }`}
                      >
                        {isComplete ? (
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="size-3.5" aria-hidden="true" />
                        )}
                        Pesos: {attr.weightSum} % de 100 %
                      </span>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent>
                    <PlanAssessmentAttributeForm
                      attributeId={attr.id}
                      attributeCode={attr.code}
                      defaults={view!.defaults}
                      items={view!.items}
                      alignedCourses={view!.alignedCourses}
                      readOnly={readOnly}
                      isSaving={savingAttributeId === attr.id}
                      isSaved={savedAttributeId === attr.id}
                      submitError={
                        attributeError?.attributeId === attr.id ? attributeError.message : null
                      }
                      onDirtyChange={(dirty) => {
                        if (dirty) {
                          setSavedAttributeId((current) => (current === attr.id ? null : current));
                        }
                      }}
                      onSave={handleSaveAttribute}
                    />
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>

          <PlanAssessmentApproveDialog
            open={approveDialogOpen}
            onOpenChange={setApproveDialogOpen}
            isApproving={approveMutation.isPending}
            errorMessage={approveError?.message ?? null}
            errorDetails={approveError?.details ?? []}
            onConfirm={handleConfirmApprove}
          />
        </div>
      )}
    </div>
  );
}
