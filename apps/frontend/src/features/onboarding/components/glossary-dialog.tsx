import { useMemo, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { GLOSSARY } from '../content/glossary';
import { searchGlossary } from '../lib/search-glossary';

export interface GlossaryDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

/** Glosario con búsqueda (HU-095, CA7): se opera con el teclado y Esc lo cierra. */
export function GlossaryDialog({ open, onOpenChange }: GlossaryDialogProps) {
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchGlossary(GLOSSARY, query), [query]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="md"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          searchRef.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Glosario</DialogTitle>
          <DialogDescription>
            Busca el significado de los términos que verás en el sistema.
          </DialogDescription>
        </DialogHeader>

        <Input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Buscar término"
          placeholder="Busca un término, por ejemplo «logro» o «Anexo 7»"
        />
        <p role="status" aria-live="polite" className="text-meta text-muted-foreground">
          {results.length === 1 ? '1 término' : `${results.length} términos`}
        </p>

        <div className="max-h-[50vh] overflow-y-auto">
          {results.length === 0 ? (
            <p className="py-6 text-center text-label text-muted-foreground">
              No encontramos ese término. Prueba con otra palabra o borra la búsqueda.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {results.map((entry) => (
                <li key={entry.id} className="py-3">
                  <p className="text-meta font-semibold uppercase tracking-wider text-muted-foreground">
                    {entry.group}
                  </p>
                  <h3 className="text-label font-semibold text-foreground">{entry.term}</h3>
                  <p className="text-label font-normal text-muted-foreground">{entry.definition}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
