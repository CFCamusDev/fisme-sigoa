import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ErrorState } from '@/components/common';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { permissionsQueryOptions } from '@/features/authorization';
import { useAuth } from '@/hooks/use-auth';
import { useOnboardingProgress } from '../hooks/use-onboarding-progress';
import { resolveNextStep, type NextStep } from '../lib/next-step';
import { resolveTourProfiles } from '../lib/resolve-tour-profiles';
import type { FirstStepRow } from '../lib/resolve-first-steps';

export interface WhatNowDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

function rowText(row: FirstStepRow): string {
  return row.count && row.count > 0 ? `${row.label} · ${row.count}` : row.label;
}

/** «¿Qué debo hacer ahora?» (HU-095, CA6): el siguiente paso del perfil y las colas con trabajo. */
export function WhatNowDialog({ open, onOpenChange }: WhatNowDialogProps) {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const permissions = useQuery({ ...permissionsQueryOptions(userId), enabled: Boolean(userId) });
  const progress = useOnboardingProgress();
  const goRef = useRef<HTMLAnchorElement>(null);

  const grants = permissions.data?.permissions;
  const milestones = progress.data?.milestones;
  let result: NextStep | null = null;
  if (grants && milestones) {
    const { primary, secondary } = resolveTourProfiles(grants);
    result = resolveNextStep({ profile: primary, secondary, grants, milestones });
  }

  // El foco inicial va al botón «Ir a …» cuando ya hay datos; si no, queda en el diálogo.
  const nextKey = result?.next?.key;
  useEffect(() => {
    if (open && nextKey) {
      goRef.current?.focus();
    }
  }, [open, nextKey]);

  const close = () => onOpenChange(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>¿Qué debo hacer ahora?</DialogTitle>
          <DialogDescription>
            Te mostramos el siguiente paso según tu avance real en el sistema.
          </DialogDescription>
        </DialogHeader>

        {progress.isError ? (
          <ErrorState
            title="No se pudo consultar tu avance"
            message="Ocurrió un problema al leer tus datos. Inténtalo de nuevo."
            onRetry={() => void progress.refetch()}
          />
        ) : !result ? (
          <p className="text-label text-muted-foreground" aria-busy="true">
            Cargando tu avance…
          </p>
        ) : result.upToDate ? (
          <p className="rounded-md bg-muted p-4 text-label font-medium text-foreground">
            Estás al día.
          </p>
        ) : (
          <div className="space-y-4">
            {result.next ? (
              <div className="space-y-2">
                <p className="text-meta font-bold uppercase tracking-wider text-muted-foreground">
                  Tu siguiente paso
                </p>
                <p className="text-label font-semibold text-foreground">{rowText(result.next)}</p>
                {result.next.href && result.next.goToLabel ? (
                  <Button asChild>
                    <Link ref={goRef} to={result.next.href} onClick={close}>
                      {result.next.goToLabel}
                    </Link>
                  </Button>
                ) : null}
              </div>
            ) : null}
            {result.queues.length > 0 ? (
              <div className="space-y-2">
                <p className="text-meta font-bold uppercase tracking-wider text-muted-foreground">
                  También tienes pendiente
                </p>
                <ul className="divide-y divide-border">
                  {result.queues.map((row) =>
                    row.href && row.goToLabel ? (
                      <li
                        key={row.key}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <span className="text-label text-foreground">{rowText(row)}</span>
                        <Link
                          to={row.href}
                          onClick={close}
                          className="rounded-md px-2.5 py-1 text-label font-semibold text-brand-700 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          {row.goToLabel}
                        </Link>
                      </li>
                    ) : null,
                  )}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
