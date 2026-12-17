import { StatusBadge } from '@/components/common/status-badge';

const NUMBER_FORMATTER = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

export interface ImprovementActionSourceItem {
  readonly attributeCode: string;
  readonly attributeName: string;
  readonly combinedAchievement: number;
  readonly target: number;
}

export interface ImprovementActionSourceSummaryProps {
  /** Resultado de origen; `null` si no se pudo leer (la acción igual puede registrarse). */
  readonly item: ImprovementActionSourceItem | null;
  readonly semester: string | undefined;
}

/** Resumen de solo lectura del resultado que la acción de mejora atiende (RN-090). */
export function ImprovementActionSourceSummary({
  item,
  semester,
}: ImprovementActionSourceSummaryProps) {
  return (
    <section
      aria-labelledby="improvement-source-title"
      className="space-y-2 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h2 id="improvement-source-title" className="text-h3 font-semibold">
        Resultado de origen
      </h2>
      {item ? (
        <div className="space-y-1 text-small">
          <div className="font-medium">
            {item.attributeCode} · {item.attributeName}
            {semester ? ` · Semestre ${semester}` : ''}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status="NOT_MET" label="No cumple la meta" />
            <span>
              {NUMBER_FORMATTER.format(item.combinedAchievement)} % frente a una meta de{' '}
              {NUMBER_FORMATTER.format(item.target)} %.
            </span>
          </div>
        </div>
      ) : (
        <p className="text-small text-muted-foreground">
          No se pudo mostrar el resumen del resultado de origen, pero la acción se vinculará a él.
        </p>
      )}
    </section>
  );
}
