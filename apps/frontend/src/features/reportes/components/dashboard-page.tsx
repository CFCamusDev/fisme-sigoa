import { PageHeader } from '@/components/common/page-header';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-error';
import { useDashboard } from '../hooks/use-dashboard';
import { ActivitiesPanel } from './activities-panel';
import { AttributeAchievementChart } from './attribute-achievement-chart';
import { MyCoursesPanel } from './my-courses-panel';
import { StatusCountPanel } from './status-count-panel';
import { SurveyParticipationPanel } from './survey-participation-panel';

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return 'No se pudo cargar el dashboard. Inténtalo de nuevo.';
}

/**
 * Dashboard general (HU-069, RF-069). Muestra lo que el servidor devolvió para el alcance del
 * usuario: las secciones que no le corresponden llegan en `null` y no se dibujan.
 */
export function DashboardPage() {
  const query = useDashboard();
  const data = query.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Resumen del estado de ejecuciones, actividades, encuestas, logro por AG y acciones de mejora."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            {query.isFetching ? 'Actualizando...' : 'Actualizar'}
          </Button>
        }
      />

      {query.isPending ? (
        <LoadingState message="Cargando dashboard..." />
      ) : query.isError || !data ? (
        <ErrorState
          title="No se pudo cargar el dashboard"
          message={getErrorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <div className="space-y-6">
          {data.semester && (
            <p className="text-small text-muted-foreground">
              Semestre de referencia: {data.semester.code}
            </p>
          )}
          {data.executionsByStatus && (
            <StatusCountPanel
              title="Ejecuciones por estado"
              description="Avance de las ejecuciones de proceso del programa."
              items={data.executionsByStatus}
            />
          )}
          {data.activities && (
            <ActivitiesPanel activities={data.activities} upcomingDays={data.upcomingDays} />
          )}
          {data.surveyParticipation && (
            <SurveyParticipationPanel surveys={data.surveyParticipation} />
          )}
          {data.attributeAchievement && (
            <AttributeAchievementChart
              attributes={data.attributeAchievement}
              semesterCode={data.semester?.code ?? null}
            />
          )}
          {data.myCourses && (
            <MyCoursesPanel courses={data.myCourses} semesterCode={data.semester?.code ?? null} />
          )}
          <StatusCountPanel
            title={
              data.scope === 'OWN' ? 'Mis acciones de mejora' : 'Acciones de mejora por estado'
            }
            description={
              data.scope === 'OWN'
                ? 'Acciones de mejora a tu cargo.'
                : 'Acciones de mejora del programa.'
            }
            items={data.improvementActionsByStatus}
          />
        </div>
      )}
    </div>
  );
}
