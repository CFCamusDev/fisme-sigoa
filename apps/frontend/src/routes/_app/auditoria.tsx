import { createFileRoute } from '@tanstack/react-router';
import { AuditPage } from '@/features/auditoria';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/auditoria')({
  beforeLoad: () => guardPermission('auditoria.ver', 'GLOBAL'),
  component: AuditRouteComponent,
});

function AuditRouteComponent() {
  return <AuditPage />;
}
