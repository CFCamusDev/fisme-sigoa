import { createFileRoute } from '@tanstack/react-router';
import { PendingInstrumentsPage } from '@/features/measurement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/instrumentos-por-aprobar')({
  beforeLoad: () => guardPermission('instrumento.aprobar', 'GLOBAL'),
  component: PendingInstrumentsRouteComponent,
});

function PendingInstrumentsRouteComponent() {
  return <PendingInstrumentsPage />;
}
