import { createFileRoute } from '@tanstack/react-router';
import { OfferingInstrumentsPage } from '@/features/measurement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/cursos-semestre_/$offeringId/instrumentos')({
  beforeLoad: () => guardPermission('instrumento.ver', 'OWN'),
  component: OfferingInstrumentsRouteComponent,
});

function OfferingInstrumentsRouteComponent() {
  const { offeringId } = Route.useParams();
  return <OfferingInstrumentsPage offeringId={offeringId} />;
}
