import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';

export interface MinutesPageProps {
  readonly sessionId: string;
}

/** Página del acta de una sesión (HU-042). La vista del acta y su generación llegan en T-042-14. */
export function MinutesPage({ sessionId }: MinutesPageProps) {
  return (
    <section
      aria-labelledby="minutes-heading"
      className="bg-background text-foreground space-y-6 p-6"
      data-session-id={sessionId}
    >
      <header className="space-y-1">
        <Link
          to="/sesiones"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Volver a sesiones</span>
        </Link>
        <h1 id="minutes-heading" className="text-2xl font-semibold tracking-tight">
          Acta de la sesión
        </h1>
      </header>
    </section>
  );
}
