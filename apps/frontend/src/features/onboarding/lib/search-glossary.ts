import type { GlossaryTerm } from '../content/types';

/** Minúsculas y sin tildes, para que «logro» encuentre «Logro» y «medicion» encuentre «Medición». */
export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

/** Filtra los términos por nombre, alias o definición; sin texto devuelve todos. Función pura. */
export function searchGlossary(
  terms: readonly GlossaryTerm[],
  query: string,
): readonly GlossaryTerm[] {
  const needle = normalizeSearch(query);
  if (!needle) {
    return terms;
  }
  return terms.filter((entry) =>
    [entry.term, ...entry.aliases, entry.definition].some((text) =>
      normalizeSearch(text).includes(needle),
    ),
  );
}
