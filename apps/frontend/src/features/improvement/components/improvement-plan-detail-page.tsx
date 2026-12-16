import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, CircleAlert } from 'lucide-react';
import { Can } from '@/components/common/can';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDate } from '@/lib/date';
import { usePermission } from '@/hooks/use-permission';
import { useImprovementPlan } from '../hooks';
import { CloseImprovementPlanButton } from './close-improvement-plan-button';
import { DownloadAnnex4Button } from './download-annex-4-button';
import { SubmitImprovementPlanForm } from './submit-improvement-plan-form';

export interface ImprovementPlanDetailPageProps {
  readonly planId: string;
}

export function ImprovementPlanDetailPage({ planId }: ImprovementPlanDetailPageProps) {
  const [feedback, setFeedback] = useState<string | null>(null);
  const { allowed: canViewAllActions } = usePermission('accion_mejora.ver', 'GLOBAL');
  const planQuery = useImprovementPlan(planId);
  const plan = planQuery.data;

  return (
    <div className="space-y-6 bg-background text-foreground">
      <div>
        <Link
          to="/planes-mejora"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Volver a planes de mejora
        </Link>
      </div>

      {planQuery.isLoading && (
        <p className="text-sm text-muted-foreground">Cargando plan de mejora…</p>
      )}

      {planQuery.isError && (
        <Alert variant="danger">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>No se pudo cargar el detalle del plan de mejora.</AlertDescription>
        </Alert>
      )}

      {plan && (
        <>
          <PageHeader
            title={`Plan de mejora ${plan.year}`}
            description={`Periodo ${plan.year}-I y ${plan.year}-II · Creado el ${formatDate(plan.createdAt)}`}
            actions={
              <div className="flex flex-wrap items-start gap-3">
                {plan.status === 'IN_FOLLOW_UP' && (
                  <Can permission="plan_mejora.editar" scope="GLOBAL">
                    <CloseImprovementPlanButton
                      planId={plan.id}
                      year={plan.year}
                      hasActions={plan.actions.length > 0}
                      pendingEvaluationCount={
                        plan.actions.filter((action) => action.status !== 'EVALUATED').length
                      }
                      onClosed={() => {
                        setFeedback('Plan de mejora cerrado.');
                      }}
                    />
                  </Can>
                )}
                <DownloadAnnex4Button planId={plan.id} />
                <StatusBadge
                  status={plan.status}
                  label={plan.status === 'APPROVED' ? 'Aprobado' : undefined}
                />
              </div>
            }
          />

          {feedback && (
            <Alert>
              <AlertDescription>{feedback}</AlertDescription>
            </Alert>
          )}

          {plan.canClose && (
            <Alert>
              <AlertDescription>
                Todas las acciones están evaluadas. Quien tenga permiso para editar planes ya puede
                cerrarlo.
              </AlertDescription>
            </Alert>
          )}

          {plan.status === 'DRAFT' && (
            <Can permission="plan_mejora.editar" scope="GLOBAL">
              <SubmitImprovementPlanForm
                planId={plan.id}
                onSubmitted={() => {
                  setFeedback('Plan de mejora enviado a aprobación.');
                }}
              />
            </Can>
          )}

          <section className="rounded-lg border border-border bg-card text-card-foreground shadow-sm">
            <div className="p-4 pb-2 sm:p-6">
              <h2 className="text-base font-semibold text-foreground">
                Acciones incluidas ({plan.actions.length})
              </h2>
            </div>
            <div className="p-4 pt-2 sm:p-6 sm:pt-2">
              {plan.actions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Este plan no tiene acciones asociadas.
                </p>
              ) : (
                <Table>
                  <caption className="sr-only">Acciones del plan de mejora {plan.year}</caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Acción de mejora</TableHead>
                      <TableHead scope="col">Nombre</TableHead>
                      <TableHead scope="col">Plazo</TableHead>
                      <TableHead scope="col">Metas</TableHead>
                      <TableHead scope="col">Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plan.actions.map((action) => (
                      <TableRow key={action.id}>
                        <TableCell className="font-semibold text-foreground">
                          {canViewAllActions ? (
                            <Link
                              to="/acciones-mejora/$actionId"
                              params={{ actionId: action.id }}
                              className="text-primary underline"
                            >
                              {action.code}
                            </Link>
                          ) : (
                            <span>{action.code}</span>
                          )}
                        </TableCell>
                        <TableCell className="text-foreground">{action.name}</TableCell>
                        <TableCell className="text-foreground">
                          {formatDate(action.deadline)}
                        </TableCell>
                        <TableCell className="text-foreground">{action.goals}</TableCell>
                        <TableCell>
                          <StatusBadge
                            status={action.status}
                            label={action.status === 'APPROVED' ? 'Aprobada' : undefined}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
