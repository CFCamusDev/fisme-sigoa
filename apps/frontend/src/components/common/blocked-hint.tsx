import { Link } from '@tanstack/react-router';
import { Lock } from 'lucide-react';
import type { PermissionScope } from '@sigoa/shared';
import { usePermission } from '@/hooks/use-permission';

export interface BlockedHintAction {
  /** Destino del paso previo que desbloquea la acción. */
  readonly to: string;
  readonly label: string;
  /** Permiso que da acceso al destino; sin él se muestra «Pídelo a …». */
  readonly permission?: string;
  readonly scope?: PermissionScope;
}

export interface BlockedHintProps {
  /** Identificador opcional para enlazar con `aria-describedby`. */
  readonly id?: string;
  /** Por qué la acción no está disponible todavía. */
  readonly reason: string;
  readonly action?: BlockedHintAction;
  /** Quién puede hacer el paso previo, con su preposición («al Presidente del Comité»). */
  readonly askTo?: string;
}

function HintAction({
  action,
  askTo,
}: {
  readonly action: BlockedHintAction;
  readonly askTo: string | undefined;
}) {
  const { allowed, isLoading } = usePermission(action.permission ?? '', action.scope ?? 'GLOBAL');
  const canOpen = action.permission === undefined || (!isLoading && allowed);

  if (canOpen) {
    return (
      <Link
        to={action.to}
        className="mt-1 inline-flex rounded-md text-label font-semibold text-brand-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {action.label} →
      </Link>
    );
  }
  if (isLoading || !askTo) {
    return null;
  }
  return <p className="mt-1 text-label text-muted-foreground">Pídelo {askTo}.</p>;
}

/**
 * Explica por qué una acción aún no está disponible y lleva al paso previo (HU-095, CA9). Solo
 * orienta: el servidor sigue validando. Con icono y texto, nunca solo color.
 */
export function BlockedHint({ id, reason, action, askTo }: BlockedHintProps) {
  return (
    <div
      id={id}
      role="note"
      className="flex items-start gap-3 rounded-lg border border-border bg-muted p-4 text-foreground"
    >
      <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-label font-medium">{reason}</p>
        {action ? <HintAction action={action} askTo={askTo} /> : null}
      </div>
    </div>
  );
}
