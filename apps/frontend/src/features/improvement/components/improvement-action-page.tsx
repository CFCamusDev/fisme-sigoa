import type { ImprovementActionPrefillSearchDto } from '@sigoa/shared';

export interface ImprovementActionPageProps {
  /** Prellenado que llega desde la alerta de resultados bajo la meta (HU-062). */
  readonly prefill?: Partial<ImprovementActionPrefillSearchDto>;
}

/** Página de registro de una acción de mejora (HU-064). El formulario se incorpora en T-064-12. */
export function ImprovementActionPage({ prefill }: ImprovementActionPageProps) {
  return (
    <section aria-labelledby="improvement-action-title" className="space-y-4">
      <h1 id="improvement-action-title" className="text-2xl font-semibold text-foreground">
        Registrar acción de mejora
      </h1>
      <p
        className="text-sm text-muted-foreground"
        data-prefilled={prefill?.attributeId ? 'yes' : 'no'}
      >
        Atiende los resultados que no cumplen la meta.
      </p>
    </section>
  );
}
