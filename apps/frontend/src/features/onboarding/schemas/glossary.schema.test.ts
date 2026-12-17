import { describe, expect, it } from 'vitest';
import { GLOSSARY } from '../content/glossary';
import { normalizeSearch, searchGlossary } from '../lib/search-glossary';
import { glossarySchema, glossaryTermSchema } from './glossary.schema';

describe('glossary content', () => {
  it('has unique terms without fixed figures', () => {
    const parsed = glossarySchema.safeParse(GLOSSARY);
    expect(parsed.error?.issues ?? []).toEqual([]);
    expect(
      glossaryTermSchema.safeParse({ ...GLOSSARY[0], definition: 'La meta es 70% del total' })
        .success,
    ).toBe(false);
  });

  it('covers the OE, AG, the eleven annexes and the execution states', () => {
    const ids = GLOSSARY.map((entry) => entry.id);
    expect(ids).toEqual(expect.arrayContaining(['oe', 'ag', 'minutes', 'status-closed']));
    expect(GLOSSARY.filter((entry) => entry.group === 'Anexos')).toHaveLength(11);
    expect(GLOSSARY.filter((entry) => entry.group === 'Estados')).toHaveLength(6);
  });
});

describe('searchGlossary', () => {
  it('filters by term and alias ignoring accents and case', () => {
    expect(normalizeSearch('  MEDICIÓN ')).toBe('medicion');
    const byAccentless = searchGlossary(GLOSSARY, 'medicion directa').map((entry) => entry.id);
    expect(byAccentless).toContain('direct-measurement');
    const byAlias = searchGlossary(GLOSSARY, 'rubrica').map((entry) => entry.id);
    expect(byAlias).toContain('instrument');
    const byAnnex = searchGlossary(GLOSSARY, 'anexo 7').map((entry) => entry.id);
    expect(byAnnex).toContain('annex-7');
  });

  it('returns everything for an empty query and nothing for an unknown one', () => {
    expect(searchGlossary(GLOSSARY, '   ')).toHaveLength(GLOSSARY.length);
    expect(searchGlossary(GLOSSARY, 'zzzz-inexistente')).toHaveLength(0);
  });
});
