import { NAV_GROUPS } from '@/components/layout/nav-items';
import { PAGE_SCREEN_LABELS } from '../content/page-anchors';

/** Nombre legible de una pantalla (ruta del menú o patrón con parámetros), si se conoce. */
export function screenLabel(screen: string): string | undefined {
  const item = NAV_GROUPS.flatMap((group) => group.items).find(
    (candidate) => candidate.href === screen,
  );
  return item?.title ?? PAGE_SCREEN_LABELS[screen];
}
