import { useState } from 'react';
import { useRouterState } from '@tanstack/react-router';
import {
  BookOpen,
  ChevronDown,
  CircleHelp,
  Compass,
  GraduationCap,
  ListChecks,
  Route,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useFlowTours } from '../hooks/use-flow-tours';
import { useTour } from '../hooks/use-tour';
import { GlossaryDialog } from './glossary-dialog';
import { WhatNowDialog } from './what-now-dialog';

/**
 * Menú de ayuda de la cabecera (HU-073, CA2; HU-095, CA4): repite el tour del perfil, ofrece el de
 * Docente si el usuario también lo es y marca como nuevo el contenido que cambió de versión.
 */
export function HelpMenu() {
  const { isReady, seenStatus, secondaryProfile, startTour } = useTour();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const flows = useFlowTours(pathname);
  const hasNewTour = seenStatus === 'stale';
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [whatNowOpen, setWhatNowOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-tour="help-menu"
            aria-label={hasNewTour ? 'Menú de ayuda, hay un recorrido nuevo' : 'Menú de ayuda'}
            className="relative inline-flex items-center gap-2 rounded-full bg-brand-800/60 px-3 py-1.5 text-meta font-medium text-brand-100 transition-colors motion-color hover:bg-brand-800 focus-ring"
          >
            <CircleHelp className="size-4 shrink-0" aria-hidden="true" />
            <span className="hidden md:inline-block">Ayuda</span>
            <ChevronDown className="size-3.5 shrink-0 opacity-80" aria-hidden="true" />
            {hasNewTour && (
              <span
                aria-hidden="true"
                data-testid="help-new-dot"
                className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-brand-900 bg-brand-100"
              />
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={!isReady} onSelect={() => startTour()}>
            <Compass className="size-4 shrink-0" aria-hidden="true" />
            <span>{hasNewTour ? 'Ver tour · nuevo' : 'Ver tour'}</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setWhatNowOpen(true)}>
            <ListChecks className="size-4 shrink-0" aria-hidden="true" />
            <span>¿Qué debo hacer ahora?</span>
          </DropdownMenuItem>
          {secondaryProfile && (
            <DropdownMenuItem disabled={!isReady} onSelect={() => startTour(secondaryProfile)}>
              <GraduationCap className="size-4 shrink-0" aria-hidden="true" />
              <span>Ver tour de Docente</span>
            </DropdownMenuItem>
          )}
          {flows.tours.map((tour) => (
            <DropdownMenuItem
              key={tour.id}
              disabled={!flows.isReady}
              onSelect={() => flows.startFlow(tour)}
            >
              <Route className="size-4 shrink-0" aria-hidden="true" />
              <span>Cómo funciona: {tour.title}</span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => setGlossaryOpen(true)}>
            <BookOpen className="size-4 shrink-0" aria-hidden="true" />
            <span>Glosario</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <WhatNowDialog open={whatNowOpen} onOpenChange={setWhatNowOpen} />
      <GlossaryDialog open={glossaryOpen} onOpenChange={setGlossaryOpen} />
    </>
  );
}
