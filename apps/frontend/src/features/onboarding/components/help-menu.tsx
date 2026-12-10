import { ChevronDown, CircleHelp, Compass } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTour } from '../hooks/use-tour';

/** Menú de ayuda de la cabecera (HU-073, CA2): permite repetir el tour de bienvenida. */
export function HelpMenu() {
  const { isReady, startTour } = useTour();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-tour="help-menu"
          aria-label="Menú de ayuda"
          className="inline-flex items-center gap-2 rounded-full bg-brand-800/60 px-3 py-1.5 text-meta font-medium text-brand-100 transition-colors motion-color hover:bg-brand-800 focus-ring"
        >
          <CircleHelp className="size-4 shrink-0" aria-hidden="true" />
          <span className="hidden md:inline-block">Ayuda</span>
          <ChevronDown className="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={!isReady} onSelect={() => startTour()}>
          <Compass className="size-4 shrink-0" aria-hidden="true" />
          <span>Ver tour</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
