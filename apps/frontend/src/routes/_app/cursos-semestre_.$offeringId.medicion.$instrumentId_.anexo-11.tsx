import { createFileRoute } from '@tanstack/react-router';
import { Annex11View } from '@/features/measurement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute(
  '/_app/cursos-semestre_/$offeringId/medicion/$instrumentId_/anexo-11',
)({
  beforeLoad: () => guardPermission('medicion.ver', 'OWN'),
  component: Annex11RouteComponent,
});

function Annex11RouteComponent() {
  const { offeringId, instrumentId } = Route.useParams();
  return <Annex11View offeringId={offeringId} instrumentId={instrumentId} />;
}
