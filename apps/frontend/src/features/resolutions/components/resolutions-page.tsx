import { useEffect, useRef, useState } from 'react';
import { CircleCheck, Plus } from 'lucide-react';
import type { ResolutionDto } from '@sigoa/shared';
import { Can } from '@/components/common/can';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { FormDialog } from '@/components/common/form-dialog';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useCatalogVersions } from '@/features/catalog';
import { FlowTourButton, tourAnchor } from '@/features/onboarding';
import { usePermission } from '@/hooks/use-permission';
import { useRestoreFocus } from '@/hooks/use-restore-focus';
import { useResolutions } from '../hooks/use-resolutions';
import { getResolutionErrorMessage } from '../lib/resolution-error-message';
import { formatResolutionType } from '../lib/resolution-labels';
import { RegisterResolutionForm } from './register-resolution-form';
import { ResolutionsTable } from './resolutions-table';

const LIST_PARAMS = { pageSize: 100 } as const;

export function ResolutionsPage() {
  const { data, isLoading, isError, error, refetch } = useResolutions(LIST_PARAMS);
  const versionsQuery = useCatalogVersions();
  const { allowed: canRegister } = usePermission('resolucion.registrar', 'GLOBAL');
  const [showForm, setShowForm] = useState(false);
  const [registered, setRegistered] = useState<ResolutionDto | null>(null);
  const [approved, setApproved] = useState<ResolutionDto | null>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const registeredJustNowRef = useRef(false);
  const { remember, restore } = useRestoreFocus();

  const resolutions = data?.items ?? [];
  const allVersions = versionsQuery.data?.items ?? [];
  const versionNumberById = new Map(allVersions.map((version) => [version.id, version.number]));
  const inValidation = allVersions.filter((version) => version.status === 'IN_VALIDATION');

  useEffect(() => {
    if (registered || approved) {
      messageRef.current?.focus();
    }
  }, [registered, approved]);

  function openForm(opener: HTMLElement) {
    remember(opener);
    registeredJustNowRef.current = false;
    setRegistered(null);
    setApproved(null);
    setShowForm(true);
  }

  function handleRegistered(resolution: ResolutionDto) {
    registeredJustNowRef.current = true;
    setShowForm(false);
    setApproved(null);
    setRegistered(resolution);
  }

  function handleApproved(resolution: ResolutionDto) {
    setRegistered(null);
    setApproved(resolution);
  }

  const registerButton = (
    <span className="inline-flex" {...tourAnchor('resolutions-actions')}>
      <Can permission="resolucion.registrar" scope="GLOBAL">
        <Button type="button" onClick={(event) => openForm(event.currentTarget)}>
          <Plus aria-hidden="true" />
          Registrar resolución
        </Button>
      </Can>
    </span>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Resoluciones"
        description="Resoluciones del Decano que aprueban los objetivos educacionales, los atributos del graduado y el plan de mejora."
        actions={
          <>
            <FlowTourButton screen="/resoluciones" />
            {registerButton}
          </>
        }
      />

      {(registered || approved) && (
        <div ref={messageRef} tabIndex={-1} className="outline-none focus-visible:outline-2">
          <Alert variant="success">
            <CircleCheck aria-hidden="true" />
            <AlertDescription>
              {registered
                ? `Se registró la resolución ${registered.number} de ${formatResolutionType(registered.type).toLowerCase()}. Queda pendiente de aprobación con el PDF firmado.`
                : approved
                  ? `Se aprobó la resolución ${approved.number} con su PDF firmado.`
                  : null}
            </AlertDescription>
          </Alert>
        </div>
      )}

      <FormDialog
        open={showForm}
        onOpenChange={setShowForm}
        title="Registrar resolución"
        description="Registra la resolución emitida de objetivos educacionales, atributos del graduado o plan de mejora."
        size="md"
        onRestoreFocus={() => {
          if (!registeredJustNowRef.current) {
            restore();
          }
        }}
      >
        <RegisterResolutionForm
          versions={inValidation}
          versionsLoading={versionsQuery.isLoading}
          versionsDenied={versionsQuery.isError && versionsQuery.error?.status === 403}
          inDialog
          onCancel={() => setShowForm(false)}
          onRegistered={handleRegistered}
        />
      </FormDialog>

      {isLoading && <LoadingState message="Cargando resoluciones..." />}

      {isError &&
        (error?.status === 403 ? (
          <ErrorState
            title="Acceso denegado"
            message="No tienes permiso para consultar las resoluciones."
            illustration="noPermission"
          />
        ) : (
          <ErrorState
            title="Error al cargar las resoluciones"
            message={getResolutionErrorMessage(error)}
            onRetry={() => void refetch()}
          />
        ))}

      {!isLoading && !isError && resolutions.length === 0 && (
        <EmptyState
          title="Aún no hay resoluciones registradas"
          description={
            canRegister
              ? 'Usa «Registrar resolución» para registrar la resolución del Decano de objetivos educacionales, atributos del graduado o plan de mejora y aprobarla después con su PDF firmado.'
              : 'Cuando se registren resoluciones del Decano aparecerán aquí.'
          }
          illustration="empty"
        />
      )}

      {!isLoading && !isError && resolutions.length > 0 && (
        <div {...tourAnchor('resolutions-list')}>
          <ResolutionsTable
            resolutions={resolutions}
            versionNumberById={versionNumberById}
            onApproved={handleApproved}
          />
        </div>
      )}
    </div>
  );
}
