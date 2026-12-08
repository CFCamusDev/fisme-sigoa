import { createFileRoute } from '@tanstack/react-router';
import { InstrumentBuilderPage } from '@/features/measurement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/instrumentos/$instrumentId')({
  beforeLoad: () => guardPermission('instrumento.ver', 'OWN'),
  component: InstrumentBuilderRouteComponent,
});

function InstrumentBuilderRouteComponent() {
  const { instrumentId } = Route.useParams();
  return <InstrumentBuilderPage instrumentId={instrumentId} />;
}
