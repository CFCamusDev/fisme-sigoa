import type { ReactNode } from 'react';
import { TOUR_PREVIEWS, type TourPreviewId } from '../content/tour-previews';
import { tourAnchor } from '../lib/tour-anchor';
import { useTourPreviewStore } from '../stores/tour-preview.store';
import { TourPreview, type TourPreviewItem } from './tour-preview';

/**
 * Lugar de la pantalla donde se dibuja la vista previa de un paso sin datos: ocupa el lugar de su
 * estado vacío (`children`). Fuera de un recorrido, o con otra vista previa activa, pinta solo los
 * `children` (HU-095, T-095-33, T-095-35).
 */
export function TourPreviewSlot({
  id,
  children = null,
  columns,
  actions,
}: {
  readonly id: TourPreviewId;
  /** Encabezados reales de la tabla (vista `columns`); los aporta la pantalla, dueña de sus textos. */
  readonly columns?: readonly TourPreviewItem[];
  /** Botones reales de la fila (vista `row-actions`). */
  readonly actions?: readonly TourPreviewItem[];
  /** Lo que la pantalla muestra normalmente en este lugar (su estado vacío); la vista lo reemplaza. */
  readonly children?: ReactNode;
}) {
  const active = useTourPreviewStore((state) => state.activePreview);
  if (active !== id) {
    return <>{children}</>;
  }
  const { shape, anchor } = TOUR_PREVIEWS[id];
  return (
    <div {...tourAnchor(anchor)}>
      <TourPreview shape={shape} columns={columns} actions={actions} />
    </div>
  );
}
