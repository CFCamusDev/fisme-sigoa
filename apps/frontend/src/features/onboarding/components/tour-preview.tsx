import type { TourPreviewShape } from '../content/tour-previews';

const BAR = 'rounded bg-muted';

function RowActions() {
  return (
    <div className="flex items-center gap-3">
      <div className={`h-3 w-1/4 ${BAR}`} />
      <div className={`h-3 w-1/3 ${BAR}`} />
      <div className="ml-auto flex gap-2">
        <div className={`h-7 w-24 rounded-md ${BAR}`} />
        <div className={`h-7 w-24 rounded-md ${BAR}`} />
      </div>
    </div>
  );
}

function Columns() {
  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        {['a', 'b', 'c', 'd'].map((key) => (
          <div key={key} className={`h-4 flex-1 ${BAR}`} />
        ))}
      </div>
      {['x', 'y'].map((row) => (
        <div key={row} className="flex gap-3">
          {['a', 'b', 'c', 'd'].map((key) => (
            <div key={key} className="h-3 flex-1 rounded bg-muted/60" />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Esqueleto estático con la forma del componente real, solo para los pasos de un recorrido sin datos
 * (HU-095, T-095-33). Sin cifras ni nombres: barras vacías (RN-005). No es un indicador de carga
 * (sin animación; borde discontinuo y etiqueta «Ejemplo») y no recibe foco ni clics.
 */
export function TourPreview({ shape }: { readonly shape: TourPreviewShape }) {
  return (
    <div
      aria-hidden="true"
      inert
      data-tour-preview=""
      className="pointer-events-none space-y-3 rounded-lg border border-dashed border-border bg-card p-4 text-card-foreground"
    >
      <p className="text-label font-medium text-muted-foreground">Ejemplo</p>
      {shape === 'columns' ? <Columns /> : <RowActions />}
    </div>
  );
}
