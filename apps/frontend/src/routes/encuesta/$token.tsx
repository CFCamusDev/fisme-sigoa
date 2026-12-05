import { createFileRoute } from '@tanstack/react-router';
import { PublicSurveyPage } from '@/features/surveys';

export const Route = createFileRoute('/encuesta/$token')({
  component: InvitationPublicSurveyRoute,
});

function InvitationPublicSurveyRoute() {
  const { token } = Route.useParams();
  return <PublicSurveyPage via="INVITATION" token={token} />;
}
