import { NAV_GROUPS } from '@/components/layout/nav-items';

/** Texto «Ir a <pantalla>» de un destino del menú, o null si la ruta no está en el menú. */
export function getGoToLabel(href: string): string | null {
  const item = NAV_GROUPS.flatMap((group) => group.items).find(
    (candidate) => candidate.href === href,
  );
  return item ? `Ir a ${item.title}` : null;
}
