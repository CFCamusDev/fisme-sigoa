interface SurveyBuilderPageProps {
  readonly sessionId: string;
}

export function SurveyBuilderPage({ sessionId }: SurveyBuilderPageProps) {
  return (
    <section
      aria-labelledby="survey-builder-heading"
      className="bg-background text-foreground space-y-6 p-6"
      data-session-id={sessionId}
    >
      <header className="space-y-1">
        <h1 id="survey-builder-heading" className="text-2xl font-semibold tracking-tight">
          Encuestas de la sesión
        </h1>
        <p className="text-muted-foreground text-sm">
          Administra las encuestas generadas para esta sesión con constituyentes.
        </p>
      </header>

      <div className="bg-card text-card-foreground border-border rounded-lg border p-8 text-center">
        <p className="text-foreground text-base font-medium">Aún no hay encuestas registradas</p>
        <p className="text-muted-foreground mt-1 text-sm">
          Crea una encuesta desde la plantilla de los procesos vinculados a esta sesión.
        </p>
      </div>
    </section>
  );
}
