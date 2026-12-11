import { TOUR_PREVIEWS, type TourPreviewId } from '../content/tour-previews';
import { tourAnchor } from '../lib/tour-anchor';
import { useTourPreviewStore } from '../stores/tour-preview.store';
import { TourPreview } from './tour-preview';

/**
 * Lugar de la pantalla donde se dibuja la vista previa de un paso sin datos. Fuera de un recorrido,
 * o con otra vista previa activa, no pinta nada (HU-095, T-095-33).
 */
export function TourPreviewSlot({ id }: { readonly id: TourPreviewId }) {
  const active = useTourPreviewStore((state) => state.activePreview);
  if (active !== id) {
    return null;
  }
  const { shape, anchor } = TOUR_PREVIEWS[id];
  return (
    <div {...tourAnchor(anchor)}>
      <TourPreview shape={shape} />
    </div>
  );
}
