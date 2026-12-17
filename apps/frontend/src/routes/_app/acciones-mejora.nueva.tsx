import { improvementActionPrefillSearchSchema } from '@sigoa/shared';
import { createFileRoute } from '@tanstack/react-router';
import { ImprovementActionPage } from '@/features/improvement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/acciones-mejora/nueva')({
  beforeLoad: () => guardPermission('accion_mejora.editar', 'GLOBAL'),
  // El prellenado es opcional: una búsqueda inválida se ignora en lugar de romper la página.
  validateSearch: (search: Record<string, unknown>) => {
    const parsed = improvementActionPrefillSearchSchema.partial().safeParse(search);
    return parsed.success ? parsed.data : {};
  },
  component: ImprovementActionRouteComponent,
});

function ImprovementActionRouteComponent() {
  const prefill = Route.useSearch();
  return <ImprovementActionPage prefill={prefill} />;
}
