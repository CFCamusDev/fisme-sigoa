import { PageHeader } from '@/components/common/page-header';

/** Dashboard general (HU-069, RF-069). El contenido se agrega en las tareas siguientes. */
export function DashboardPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Resumen del estado de ejecuciones, actividades, encuestas, logro por AG y acciones de mejora."
      />
    </div>
  );
}
