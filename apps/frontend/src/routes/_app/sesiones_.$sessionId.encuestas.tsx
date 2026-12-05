import { createFileRoute } from '@tanstack/react-router';
import { SurveyBuilderPage } from '@/features/surveys';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/sesiones_/$sessionId/encuestas')({
  beforeLoad: () => guardPermission('encuesta.ver'),
  component: SessionSurveysRouteComponent,
});

function SessionSurveysRouteComponent() {
  const { sessionId } = Route.useParams();
  return <SurveyBuilderPage sessionId={sessionId} />;
}
