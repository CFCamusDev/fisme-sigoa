import type { PageAnchorId } from '../content/page-anchors';

/** Atributos que marcan en una pantalla el lugar de un paso de «Cómo funciona» (sin efecto visual). */
export function tourAnchor(id: PageAnchorId): { readonly 'data-tour': string } {
  return { 'data-tour': `page:${id}` };
}
