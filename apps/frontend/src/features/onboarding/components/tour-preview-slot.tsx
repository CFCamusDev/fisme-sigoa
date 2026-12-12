import type { ReactNode } from 'react';
import { TOUR_PREVIEWS, type TourPreviewId } from '../content/tour-previews';
import { tourAnchor } from '../lib/tour-anchor';
import { useTourPreviewStore } from '../stores/tour-preview.store';
import { TourPreview } from './tour-preview';

/**
 * Lugar de la pantalla donde se dibuja la vista previa de un paso sin datos: ocupa el lugar de su
 * estado vacío (`children`). Fuera de un recorrido, o con otra vista previa activa, pinta solo los
 * `children` (HU-095, T-095-33, T-095-35).
 */
export function TourPreviewSlot({
  id,
  children = null,
}: {
  readonly id: TourPreviewId;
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
      <TourPreview shape={shape} />
    </div>
  );
}
