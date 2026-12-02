import type { StakeholderDto } from '@sigoa/shared';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/date';
import { useStakeholderHistory } from '../hooks/use-stakeholder-history';
import { getStakeholderErrorMessage } from '../lib/stakeholder-error-message';
import { STAKEHOLDER_KIND_LABELS, getStakeholderDocumentLabel } from '../lib/stakeholder-labels';
import { StakeholderHistoryYearSection } from './stakeholder-history-year-section';

export interface StakeholderDetailPageProps {
  readonly stakeholderId: string;
  readonly onBack?: () => void;
}

function buildContactRows(stakeholder: StakeholderDto): { label: string; value: string }[] {
  const rows: { label: string; value: string | null }[] = [
    { label: 'Documento', value: getStakeholderDocumentLabel(stakeholder) },
    { label: 'Correo', value: stakeholder.email },
    { label: 'Celular', value: stakeholder.mobile },
    { label: 'Cargo', value: stakeholder.position },
    { label: 'Institución', value: stakeholder.institution },
    { label: 'Sector', value: stakeholder.sector },
    {
      label: 'Año de egreso',
      value: stakeholder.graduationYear === null ? null : String(stakeholder.graduationYear),
    },
    { label: 'Ciclo', value: stakeholder.cycle },
  ];
  return rows.filter((row): row is { label: string; value: string } => Boolean(row.value));
}

/** Ficha del constituyente con su historial de participación por año (HU-024, RF-024). */
export function StakeholderDetailPage({ stakeholderId, onBack }: StakeholderDetailPageProps) {
  const history = useStakeholderHistory(stakeholderId);

  const backButton = onBack ? (
    <Button type="button" variant="outline" onClick={onBack}>
      Volver a constituyentes
    </Button>
  ) : undefined;

  if (history.isPending) {
    return <LoadingState message="Cargando ficha del constituyente..." />;
  }

  if (history.isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Ficha del constituyente" actions={backButton} />
        <ErrorState
          title="No se pudo cargar la ficha"
          message={getStakeholderErrorMessage(history.error)}
          onRetry={() => void history.refetch()}
        />
      </div>
    );
  }

  const { stakeholder, years } = history.data;
  const contactRows = buildContactRows(stakeholder);

  return (
    <div className="space-y-6">
      <PageHeader
        title={stakeholder.fullName}
        description={`${STAKEHOLDER_KIND_LABELS[stakeholder.kind]} · Ficha e historial de participación`}
        actions={backButton}
      />

      <section
        aria-labelledby="stakeholder-data-heading"
        className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
      >
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="stakeholder-data-heading" className="text-h2 font-bold text-foreground">
            Datos del constituyente
          </h2>
          <StatusBadge status={stakeholder.status} />
        </div>
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {contactRows.map((row) => (
            <div key={row.label}>
              <dt className="text-label text-muted-foreground">{row.label}</dt>
              <dd className="text-body text-foreground">{row.value}</dd>
            </div>
          ))}
        </dl>
        {stakeholder.status === 'VOIDED' && stakeholder.voidReason ? (
          <Alert>
            <AlertDescription>
              <span className="font-medium text-foreground">Motivo de anulación:</span>{' '}
              {stakeholder.voidReason}
              {stakeholder.voidedAt ? ` (${formatDate(stakeholder.voidedAt)})` : ''}
            </AlertDescription>
          </Alert>
        ) : null}
      </section>

      {years.length === 0 ? (
        <EmptyState
          title="Aún no participó en ningún proceso"
          description="Cuando figure en una lista, asista a una sesión o responda una encuesta, su historial aparecerá aquí."
        />
      ) : (
        years.map((group) => <StakeholderHistoryYearSection key={group.year} group={group} />)
      )}
    </div>
  );
}
