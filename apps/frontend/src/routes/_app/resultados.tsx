import { createFileRoute } from '@tanstack/react-router';
import { AttributeResultsPage } from '@/features/results';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/resultados')({
  beforeLoad: () => guardPermission('resultado.ver', 'GLOBAL'),
  component: AttributeResultsRouteComponent,
});

function AttributeResultsRouteComponent() {
  return <AttributeResultsPage />;
}
