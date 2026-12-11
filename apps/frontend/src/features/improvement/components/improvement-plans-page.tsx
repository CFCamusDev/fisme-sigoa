import { useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { CircleAlert, Plus } from 'lucide-react';
import { Can } from '@/components/common/can';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDate } from '@/lib/date';
import { useQuery } from '@tanstack/react-query';
import { permissionsQueryOptions } from '@/features/authorization';
import { useAuth } from '@/hooks/use-auth';
import { useImprovementPlans } from '../hooks';
import { getImprovementPlansDescription } from '../lib/get-improvement-plans-description';
import { CreateImprovementPlanForm } from './create-improvement-plan-form';
import { FlowTourButton, tourAnchor } from '@/features/onboarding';

export function ImprovementPlansPage() {
  const navigate = useNavigate();
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const { user } = useAuth();
  const permissionsQuery = useQuery({
    ...permissionsQueryOptions(user?.id ?? ''),
    enabled: Boolean(user?.id),
  });
  const grants = permissionsQuery.data?.permissions;
  const plansQuery = useImprovementPlans({ page: 1, pageSize: 20 });

  const plans = plansQuery.data?.items ?? [];

  return (
    <div className="space-y-6 bg-background text-foreground">
      <PageHeader
        title="Plan de mejora"
        description={getImprovementPlansDescription(grants)}
        actions={
          <>
            <FlowTourButton screen="/planes-mejora" />
            <span className="inline-flex" {...tourAnchor('plans-actions')}>
              <Can permission="plan_mejora.editar" scope="GLOBAL">
                {!showCreateForm && (
                  <Button type="button" onClick={() => setShowCreateForm(true)}>
                    <Plus className="mr-1.5 size-4" aria-hidden="true" />
                    Crear plan
                  </Button>
                )}
              </Can>
            </span>
          </>
        }
      />

      {feedback && (
        <Alert>
          <AlertDescription>{feedback}</AlertDescription>
        </Alert>
      )}

      {showCreateForm && (
        <Can permission="plan_mejora.editar" scope="GLOBAL">
          <CreateImprovementPlanForm
            onCancel={() => setShowCreateForm(false)}
            onCreated={(plan) => {
              setShowCreateForm(false);
              setFeedback(`Plan de mejora ${plan.year} creado en Borrador.`);
              void navigate({ to: '/planes-mejora/$planId', params: { planId: plan.id } });
            }}
          />
        </Can>
      )}

      <section className="rounded-lg border border-border bg-card text-card-foreground shadow-sm">
        <div className="p-4 pb-2 sm:p-6">
          <h2 className="text-base font-semibold text-foreground">Planes registrados</h2>
        </div>

        <div className="p-4 pt-2 sm:p-6 sm:pt-2">
          {plansQuery.isLoading && (
            <p className="text-sm text-muted-foreground">Cargando planes de mejora…</p>
          )}

          {plansQuery.isError && (
            <Alert variant="danger">
              <CircleAlert aria-hidden="true" />
              <AlertDescription>No se pudieron cargar los planes de mejora.</AlertDescription>
            </Alert>
          )}

          {!plansQuery.isLoading && !plansQuery.isError && plans.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Aún no hay planes de mejora registrados.
            </p>
          )}

          {plans.length > 0 && (
            <Table {...tourAnchor('plans-list')}>
              <caption className="sr-only">Listado de planes de mejora anuales</caption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Año</TableHead>
                  <TableHead scope="col">Estado</TableHead>
                  <TableHead scope="col">Acciones</TableHead>
                  <TableHead scope="col">Enviado</TableHead>
                  <TableHead scope="col">Aprobado</TableHead>
                  <TableHead scope="col">Detalle</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {plans.map((plan) => (
                  <TableRow key={plan.id}>
                    <TableCell className="font-semibold text-foreground">{plan.year}</TableCell>
                    <TableCell>
                      <StatusBadge
                        status={plan.status}
                        label={plan.status === 'APPROVED' ? 'Aprobado' : undefined}
                      />
                    </TableCell>
                    <TableCell className="text-foreground">{plan.actionCount}</TableCell>
                    <TableCell className="text-foreground">
                      {plan.submittedAt ? formatDate(plan.submittedAt) : '—'}
                    </TableCell>
                    <TableCell className="text-foreground">
                      {plan.approvedAt ? formatDate(plan.approvedAt) : '—'}
                    </TableCell>
                    <TableCell>
                      <Link
                        to="/planes-mejora/$planId"
                        params={{ planId: plan.id }}
                        className="text-sm font-medium text-primary underline"
                      >
                        Ver detalle
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </section>
    </div>
  );
}
