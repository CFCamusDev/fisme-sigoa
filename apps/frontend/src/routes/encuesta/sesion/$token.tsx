import { createFileRoute } from '@tanstack/react-router';
import { PublicSurveyPage } from '@/features/surveys';

export const Route = createFileRoute('/encuesta/sesion/$token')({
  component: SessionPublicSurveyRoute,
});

function SessionPublicSurveyRoute() {
  const { token } = Route.useParams();
  return <PublicSurveyPage via="SESSION_LINK" token={token} />;
}
