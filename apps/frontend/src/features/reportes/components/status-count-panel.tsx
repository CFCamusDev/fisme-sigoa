import { useId } from 'react';
import { StatusBadge } from '@/components/common/status-badge';
import type { StatusKey } from '@/lib/status';

export interface StatusCountPanelProps {
  readonly title: string;
  readonly description?: string;
  readonly items: readonly { readonly status: string; readonly count: number }[];
}

const NUMBER_FORMATTER = new Intl.NumberFormat('es-PE');

/** Conteos por estado con insignia (ícono + texto): el estado nunca depende solo del color. */
export function StatusCountPanel({ title, description, items }: StatusCountPanelProps) {
  const headingId = useId();
  const total = items.reduce((sum, item) => sum + item.count, 0);

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id={headingId} className="text-lg font-semibold">
          {title}
        </h2>
        {description && <p className="text-small text-muted-foreground">{description}</p>}
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <li
            key={item.status}
            className="flex items-center justify-between gap-3 rounded-md border border-border p-3"
          >
            <StatusBadge status={item.status as StatusKey} />
            <span className="text-h3 font-semibold" aria-label={`${item.count} en este estado`}>
              {NUMBER_FORMATTER.format(item.count)}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-small text-muted-foreground">Total: {NUMBER_FORMATTER.format(total)}</p>
    </section>
  );
}
