import { createFileRoute, useNavigate, useSearch } from '@tanstack/react-router';
import { z } from 'zod';
import { StakeholdersPage } from '@/features/stakeholders';
import { guardPermission } from '@/lib/permission-guard';

const stakeholdersSearchSchema = z.object({
  editar: z.string().trim().min(1).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/constituyentes')({
  validateSearch: stakeholdersSearchSchema,
  beforeLoad: () => guardPermission('constituyente.ver'),
  component: StakeholdersRouteComponent,
});

function StakeholdersRouteComponent() {
  const search = useSearch({ strict: false }) as { editar?: string };
  const navigate = useNavigate();
  return (
    <StakeholdersPage
      initialEditId={search.editar}
      onViewDetail={(stakeholder) =>
        void navigate({
          to: '/constituyentes/$stakeholderId',
          params: { stakeholderId: stakeholder.id },
        })
      }
    />
  );
}
