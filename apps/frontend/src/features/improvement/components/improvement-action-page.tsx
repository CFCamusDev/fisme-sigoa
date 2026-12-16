import { useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import type {
  ImprovementActionPrefillSearchDto,
  RegisterImprovementActionResponseDto,
} from '@sigoa/shared';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { BlockedHint } from '@/components/common/blocked-hint';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { buttonVariants } from '@/components/ui/button';
import { useCatalogVersionDetail, useCatalogVersions } from '@/features/catalog';
import { useCurrentQualityCommittee } from '@/features/quality-committee';
import { useAttributesBelowTarget } from '@/features/results';
import { usePermission } from '@/hooks/use-permission';
import { ApiError } from '@/lib/api-error';
import { cn } from '@/lib/utils';
import { useRegisterImprovementAction } from '../hooks';
import type { ImprovementActionFormPayload } from '../schemas/improvement-action-form';
import { ImprovementActionForm, type AttributeOption } from './improvement-action-form';
import { ImprovementActionSourceSummary } from './improvement-action-source-summary';

export interface ImprovementActionPageProps {
  /** Prellenado que llega desde la alerta de resultados bajo la meta (HU-062). */
  readonly prefill?: Partial<ImprovementActionPrefillSearchDto>;
}

function getRegisterErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status !== undefined && error.status < 500) {
    // El servidor explica la causa en español (origen, AG, OE o responsable inexistentes, plazo vencido…).
    return error.message.trim() || 'No se pudo registrar la acción de mejora.';
  }
  return 'No se pudo registrar la acción de mejora. Inténtalo nuevamente.';
}

const RESULTS_LINK_CLASS = buttonVariants({ variant: 'outline' });

/** Página de registro de una acción de mejora (HU-064, RF-064). */
export function ImprovementActionPage({ prefill }: ImprovementActionPageProps) {
  const [created, setCreated] = useState<RegisterImprovementActionResponseDto | null>(null);
  const register = useRegisterImprovementAction();
  const { allowed: canViewPlan, isLoading: isPlanPermissionLoading } =
    usePermission('plan_mejora.ver');
  const committee = useCurrentQualityCommittee();
  const versions = useCatalogVersions();
  const currentVersion = useMemo(
    () =>
      [...(versions.data?.items ?? [])]
        .filter((version) => version.status === 'APPROVED')
        .sort((a, b) => b.number - a.number)[0],
    [versions.data],
  );
  const catalog = useCatalogVersionDetail(currentVersion?.id ?? '', {
    enabled: Boolean(currentVersion),
  });
  const attributeResultId = prefill?.attributeResultId;
  const belowTarget = useAttributesBelowTarget(prefill?.semester, Boolean(attributeResultId));

  const sourceItem =
    belowTarget.data?.items.find((item) => item.attributeResultId === attributeResultId) ?? null;

  const attributeOptions = useMemo<AttributeOption[]>(() => {
    const options: AttributeOption[] = (catalog.data?.attributes ?? []).map((attribute) => ({
      id: attribute.id,
      code: attribute.code,
      name: attribute.name,
    }));
    // El AG del resultado puede ser de una versión anterior del catálogo: se agrega para poder marcarlo.
    if (sourceItem && !options.some((option) => option.id === sourceItem.attributeId)) {
      options.unshift({
        id: sourceItem.attributeId,
        code: sourceItem.attributeCode,
        name: sourceItem.attributeName,
      });
    }
    return options;
  }, [catalog.data, sourceItem]);

  const header = (
    <PageHeader
      title="Registrar acción de mejora"
      description="Atiende un resultado que no cumple la meta. El código se asigna automáticamente."
    />
  );

  if (!attributeResultId) {
    return (
      <div className="space-y-6">
        {header}
        <Alert variant="warning">
          <AlertTitle>Falta el resultado de origen</AlertTitle>
          <AlertDescription>
            Abre esta pantalla desde un Atributo del Graduado que no cumple la meta, en Resultados
            por AG, para vincular la acción a su resultado.
          </AlertDescription>
        </Alert>
        <Link to="/resultados" className={cn(RESULTS_LINK_CLASS)}>
          Ir a Resultados por AG
        </Link>
      </div>
    );
  }

  if (created) {
    return (
      <div className="space-y-6">
        {header}
        <Alert variant="success">
          <AlertTitle>Acción de mejora registrada</AlertTitle>
          <AlertDescription>
            Se registró la acción de mejora <strong>{created.code}</strong>. Queda en estado{' '}
            <strong>Identificada</strong> hasta agruparla en un plan de mejora.
          </AlertDescription>
        </Alert>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/acciones-mejora/$actionId"
            params={{ actionId: created.id }}
            className={cn(buttonVariants({ variant: 'default' }))}
          >
            Ver la acción
          </Link>
          {canViewPlan && (
            <Link to="/planes-mejora" className={cn(RESULTS_LINK_CLASS)}>
              Ir al plan de mejora
            </Link>
          )}
          <Link to="/resultados" className={cn(RESULTS_LINK_CLASS)}>
            Volver a Resultados por AG
          </Link>
        </div>
        {!isPlanPermissionLoading && !canViewPlan && (
          <BlockedHint
            reason="Para agrupar esta acción en un plan de mejora necesitas acceso a Planes de mejora."
            action={{
              to: '/planes-mejora',
              label: 'Ir al plan de mejora',
              permission: 'plan_mejora.ver',
            }}
            askTo="al Presidente del Comité"
          />
        )}
      </div>
    );
  }

  if (committee.isPending || versions.isPending || (Boolean(currentVersion) && catalog.isPending)) {
    return (
      <div className="space-y-6">
        {header}
        <LoadingState message="Cargando el formulario..." />
      </div>
    );
  }

  if (committee.isError || versions.isError || catalog.isError) {
    return (
      <div className="space-y-6">
        {header}
        <ErrorState
          message="No se pudieron cargar el catálogo y el Comité de Calidad. Inténtalo nuevamente."
          onRetry={() => {
            void committee.refetch();
            void versions.refetch();
            void catalog.refetch();
          }}
        />
      </div>
    );
  }

  const members = committee.data.committee?.members ?? [];
  if (members.length === 0 || !currentVersion) {
    return (
      <div className="space-y-6">
        {header}
        {members.length === 0 ? (
          <BlockedHint
            reason="No se puede registrar todavía: el Comité de Calidad vigente debe tener miembros para asignar el responsable."
            action={{
              to: '/comite-calidad',
              label: 'Ir a Comité de Calidad',
              permission: 'comite.editar',
            }}
            askTo="al Presidente del Comité"
          />
        ) : (
          <BlockedHint
            reason="No se puede registrar todavía: no hay una versión aprobada del catálogo de OE y AG."
            action={{
              to: '/catalogo/versiones',
              label: 'Ir a Catálogo',
              permission: 'catalogo.editar',
            }}
            askTo="al Presidente del Comité"
          />
        )}
      </div>
    );
  }

  const handleSubmit = async (payload: ImprovementActionFormPayload): Promise<void> => {
    try {
      setCreated(await register.mutateAsync(payload));
    } catch {
      // El error queda en `register.error` y se muestra en el formulario.
    }
  };

  return (
    <div className="space-y-6">
      {header}
      <ImprovementActionSourceSummary item={sourceItem} semester={prefill?.semester} />
      <ImprovementActionForm
        attributeResultId={attributeResultId}
        initialAttributeId={prefill?.attributeId}
        attributes={attributeOptions}
        objectives={(catalog.data?.objectives ?? []).map((objective) => ({
          id: objective.id,
          code: objective.code,
          statement: objective.statement,
        }))}
        members={members.map((member) => ({
          id: member.id,
          fullName: member.fullName,
          degree: member.degree,
        }))}
        isSubmitting={register.isPending}
        serverError={register.error ? getRegisterErrorMessage(register.error) : null}
        onSubmit={handleSubmit}
      />
    </div>
  );
}
