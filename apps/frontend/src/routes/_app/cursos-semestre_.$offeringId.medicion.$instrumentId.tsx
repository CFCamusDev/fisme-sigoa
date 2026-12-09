import { createFileRoute } from '@tanstack/react-router';
import { MeasurementPage } from '@/features/measurement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/cursos-semestre_/$offeringId/medicion/$instrumentId')({
  beforeLoad: () => guardPermission('medicion.ver', 'OWN'),
  component: MeasurementRouteComponent,
});

function MeasurementRouteComponent() {
  const { offeringId, instrumentId } = Route.useParams();
  return <MeasurementPage offeringId={offeringId} instrumentId={instrumentId} />;
}
