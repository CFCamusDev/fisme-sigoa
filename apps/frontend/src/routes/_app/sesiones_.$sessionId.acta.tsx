import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { MinutesPage } from '@/features/minutes';
import { guardPermission } from '@/lib/permission-guard';

/** `acta` (opcional) consulta un acta concreta de la sesión, p. ej. la original Anulada (HU-046). */
const minutesSearchSchema = z.object({
  acta: z.string().min(1).max(64).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/sesiones_/$sessionId/acta')({
  beforeLoad: () => guardPermission('acta.ver'),
  validateSearch: (search: Record<string, unknown>) => minutesSearchSchema.parse(search),
  component: SessionMinutesRouteComponent,
});

function SessionMinutesRouteComponent() {
  const { sessionId } = Route.useParams();
  const { acta } = Route.useSearch();
  return <MinutesPage sessionId={sessionId} minutesId={acta} />;
}
