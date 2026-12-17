import { ChevronDown, Route } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useFlowTours } from '../hooks/use-flow-tours';

export interface FlowTourButtonProps {
  /** Ruta exacta de la pantalla (p. ej. `/mis-cursos`). */
  readonly screen: string;
}

/** Botón «Cómo funciona» de una pantalla: abre su recorrido de flujo o un menú si hay varios. */
export function FlowTourButton({ screen }: FlowTourButtonProps) {
  const { tours, isReady, startFlow } = useFlowTours(screen);
  const [first] = tours;
  if (!first) {
    return null;
  }

  if (tours.length === 1) {
    return (
      <Button
        type="button"
        variant="ghost"
        data-tour="flow-tour-button"
        disabled={!isReady}
        onClick={() => startFlow(first)}
      >
        <Route className="mr-1.5 size-4" aria-hidden="true" />
        Cómo funciona
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" data-tour="flow-tour-button" disabled={!isReady}>
          <Route className="mr-1.5 size-4" aria-hidden="true" />
          Cómo funciona
          <ChevronDown className="ml-1.5 size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {tours.map((tour) => (
          <DropdownMenuItem key={tour.id} onSelect={() => startFlow(tour)}>
            <span>{tour.title}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
