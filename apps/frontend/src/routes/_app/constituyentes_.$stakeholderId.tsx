import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { StakeholderDetailPage } from '@/features/stakeholders';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/constituyentes_/$stakeholderId')({
  beforeLoad: () => guardPermission('constituyente.ver'),
  component: StakeholderDetailRouteComponent,
});

function StakeholderDetailRouteComponent() {
  const { stakeholderId } = Route.useParams();
  const navigate = useNavigate();
  return (
    <StakeholderDetailPage
      stakeholderId={stakeholderId}
      onBack={() => void navigate({ to: '/constituyentes' })}
    />
  );
}
