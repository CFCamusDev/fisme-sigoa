import type { TourPreviewShape } from '../content/tour-previews';

/** Encabezado o botón real de la pantalla que la vista de ejemplo dibuja con su texto. */
export interface TourPreviewItem {
  readonly key: string;
  readonly label: string;
}

const BAR = 'rounded bg-muted';
const BUTTON =
  'inline-flex h-8 items-center rounded-md border border-border bg-card px-3 text-small font-medium text-foreground';
const HEADER =
  'min-w-0 flex-1 break-words rounded bg-muted px-2 py-1 text-small font-medium text-foreground';

function RowActions({ actions }: { readonly actions?: readonly TourPreviewItem[] }) {
  return (
    <div className="flex items-center gap-3">
      <div className={`h-3 w-1/4 ${BAR}`} />
      <div className={`h-3 w-1/3 ${BAR}`} />
      <div className="ml-auto flex flex-wrap justify-end gap-2">
        {actions && actions.length > 0
          ? actions.map((action) => (
              <span key={action.key} data-tour-item={action.key} className={BUTTON}>
                {action.label}
              </span>
            ))
          : [0, 1].map((key) => <div key={key} className={`h-7 w-24 rounded-md ${BAR}`} />)}
      </div>
    </div>
  );
}

function Columns({ columns }: { readonly columns?: readonly TourPreviewItem[] }) {
  const cells: readonly TourPreviewItem[] =
    columns && columns.length > 0
      ? columns
      : ['a', 'b', 'c', 'd'].map((key) => ({ key, label: '' }));
  const labelled = Boolean(columns && columns.length > 0);
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {cells.map((column) =>
          labelled ? (
            <span key={column.key} data-tour-item={column.key} className={HEADER}>
              {column.label}
            </span>
          ) : (
            <div key={column.key} className={`h-4 flex-1 ${BAR}`} />
          ),
        )}
      </div>
      {['x', 'y'].map((row) => (
        <div key={row} className="flex gap-2">
          {cells.map((column) => (
            <div key={column.key} className="h-3 min-w-0 flex-1 rounded bg-muted/60" />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Esqueleto estático con la forma del componente real, solo para los pasos de un recorrido sin datos
 * (HU-095, T-095-33, T-095-37). Los encabezados y botones llevan el texto real de la pantalla y cada
 * uno su `data-tour-item`; las celdas van vacías, sin cifras ni nombres inventados (RN-005). No es un
 * indicador de carga (sin animación; borde discontinuo y etiqueta «Ejemplo») y no recibe foco ni clics.
 */
export function TourPreview({
  shape,
  columns,
  actions,
}: {
  readonly shape: TourPreviewShape;
  readonly columns?: readonly TourPreviewItem[];
  readonly actions?: readonly TourPreviewItem[];
}) {
  return (
    <div
      aria-hidden="true"
      inert
      data-tour-preview=""
      className="pointer-events-none space-y-3 rounded-lg border border-dashed border-border bg-card p-4 text-card-foreground"
    >
      <p className="text-label font-medium text-muted-foreground">Ejemplo</p>
      {shape === 'columns' ? <Columns columns={columns} /> : <RowActions actions={actions} />}
    </div>
  );
}
