import { EmptyState, PageHeader } from '@/components/common';

export function StudyPlansPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Planes de estudio"
        description="Registra las versiones de currículo y define cuál se encuentra vigente para el programa."
      />
      <EmptyState
        title="Aún no hay planes de estudio registrados"
        description="Registra el primer currículo para establecer el plan vigente del programa."
      />
    </div>
  );
}
