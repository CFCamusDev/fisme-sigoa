import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronDown, CircleCheck, Circle } from 'lucide-react';
import { ErrorState } from '@/components/common';
import { Button } from '@/components/ui/button';
import { permissionsQueryOptions } from '@/features/authorization';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { PROFILE_LABELS } from '../content/milestones';
import { useOnboardingProgress } from '../hooks/use-onboarding-progress';
import { firstStepsStorage } from '../lib/first-steps-storage';
import { resolveFirstSteps, type FirstStepRow } from '../lib/resolve-first-steps';
import { resolveTourProfiles } from '../lib/resolve-tour-profiles';

function statusText(row: FirstStepRow): string {
  if (row.done) {
    return 'Listo';
  }
  return row.count && row.count > 0 ? `Pendiente · ${row.count}` : 'Pendiente';
}

/**
 * Tarjeta «Primeros pasos» del Panel (HU-095, CA5): hitos del perfil con su estado real. Cada fila
 * lleva icono y texto (nunca solo color) y el enlace solo aparece con el permiso.
 */
export function FirstStepsPanel() {
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const permissions = useQuery({ ...permissionsQueryOptions(userId), enabled: Boolean(userId) });
  const progress = useOnboardingProgress();

  const [collapsed, setCollapsed] = useState(() => firstStepsStorage.isCollapsed(userId));
  const [hidden, setHidden] = useState(() => firstStepsStorage.isHidden(userId));
  const [announcement, setAnnouncement] = useState('');
  const [justDone, setJustDone] = useState<ReadonlySet<string>>(new Set());
  const previous = useRef<ReadonlyMap<string, boolean> | null>(null);

  const grants = permissions.data?.permissions;
  const milestones = progress.data?.milestones;
  const summary = useMemo(() => {
    if (!grants || !milestones) {
      return null;
    }
    const { primary, secondary } = resolveTourProfiles(grants);
    return resolveFirstSteps({ profile: primary, secondary, milestones, grants });
  }, [grants, milestones]);

  // Anuncia (aria-live) el hito que pasa de Pendiente a Listo durante la sesión.
  useEffect(() => {
    if (!summary) {
      return;
    }
    const rows = summary.groups.flatMap((group) => group.rows);
    const before = previous.current;
    previous.current = new Map(rows.map((row) => [row.key, row.done]));
    if (!before) {
      return;
    }
    const completed = rows.filter((row) => row.done && before.get(row.key) === false);
    if (completed.length > 0) {
      setAnnouncement(`Listo: ${completed.map((row) => row.label).join(', ')}`);
      setJustDone(new Set(completed.map((row) => row.key)));
    }
  }, [summary]);

  const isForbidden = [401, 403].includes(
    (progress.error as { status?: number } | null)?.status ?? 0,
  );
  if (!userId || permissions.isPending || progress.isPending) {
    return (
      <section aria-labelledby="first-steps-heading" aria-busy="true" className="surface p-5">
        <h2 id="first-steps-heading" className="text-h3 font-semibold text-foreground">
          Primeros pasos
        </h2>
        <p className="mt-2 text-label text-muted-foreground">Cargando tus primeros pasos…</p>
      </section>
    );
  }
  if (progress.isError) {
    if (isForbidden) {
      return null;
    }
    return (
      <section aria-labelledby="first-steps-heading" className="space-y-3">
        <h2 id="first-steps-heading" className="sr-only">
          Primeros pasos
        </h2>
        <ErrorState
          title="No se pudo cargar «Primeros pasos»"
          message="Ocurrió un problema al consultar tu avance. Inténtalo de nuevo."
          onRetry={() => void progress.refetch()}
        />
      </section>
    );
  }
  if (!summary || summary.total === 0) {
    return null;
  }

  const allDone = summary.done === summary.total;
  if (allDone && hidden) {
    return null;
  }
  const percent = Math.round((summary.done / summary.total) * 100);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    firstStepsStorage.setCollapsed(userId, next);
  };
  const hide = () => {
    setHidden(true);
    firstStepsStorage.setHidden(userId, true);
  };

  return (
    <section
      aria-labelledby="first-steps-heading"
      className="surface space-y-4 bg-card p-5 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 id="first-steps-heading" className="text-h3 font-semibold text-foreground">
            Primeros pasos
          </h2>
          <p className="text-label text-muted-foreground">
            {allDone ? 'Todo listo' : `${summary.done} de ${summary.total} listos`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {allDone ? (
            <Button type="button" variant="outline" size="sm" onClick={hide}>
              Ocultar
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={!collapsed}
            aria-controls="first-steps-body"
            onClick={toggle}
          >
            {collapsed ? 'Mostrar' : 'Plegar'}
            <ChevronDown
              className={cn('size-4 transition-transform motion-color', !collapsed && 'rotate-180')}
              aria-hidden="true"
            />
          </Button>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Avance de primeros pasos"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 w-full overflow-hidden rounded-full bg-brand-100"
      >
        <div className="h-full rounded-full bg-brand-700" style={{ width: `${percent}%` }} />
      </div>

      <div id="first-steps-body" hidden={collapsed} className="space-y-4">
        {summary.groups.map((group, index) => (
          <div key={group.profile} className="space-y-2">
            {summary.groups.length > 1 ? (
              <h3 className="text-meta font-bold uppercase tracking-wider text-muted-foreground">
                {index === 0 ? PROFILE_LABELS[group.profile] : 'Como docente'}
              </h3>
            ) : null}
            <ul className="divide-y divide-border">
              {group.rows.map((row) => (
                <li
                  key={row.key}
                  className="flex flex-wrap items-center justify-between gap-2 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {row.done ? (
                      <span
                        className={cn(
                          'flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700',
                          justDone.has(row.key) && 'animate-in zoom-in-90 duration-150',
                        )}
                      >
                        <CircleCheck className="size-4" aria-hidden="true" />
                      </span>
                    ) : (
                      <span className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
                        <Circle className="size-4" aria-hidden="true" />
                      </span>
                    )}
                    <span className="text-label font-medium text-foreground">{row.label}</span>
                    <span className="text-meta text-muted-foreground">{statusText(row)}</span>
                  </div>
                  {row.href && row.goToLabel ? (
                    <Link
                      to={row.href}
                      className="rounded-md px-2.5 py-1 text-label font-semibold text-brand-700 transition-colors motion-color hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {row.goToLabel}
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>
    </section>
  );
}
