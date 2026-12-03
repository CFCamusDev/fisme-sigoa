import { useId } from 'react';
import { BadgeCheck } from 'lucide-react';
import type { MinutesSignatureDto } from '@sigoa/shared';
import { formatMinutesDateTime } from '../lib/minutes-labels';
import { formatMinutesFileSize } from '../lib/signed-pdf';

export interface MinutesSignatureCardProps {
  readonly signature: MinutesSignatureDto;
}

/** Datos de la firma de un acta Firmada (HU-045, CA1): fecha, tamaño y hash SHA-256 del PDF. */
export function MinutesSignatureCard({ signature }: MinutesSignatureCardProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h2 id={headingId} className="inline-flex items-center gap-2 text-base font-semibold">
        <BadgeCheck className="size-4" aria-hidden="true" />
        <span>Acta firmada</span>
      </h2>
      <p className="text-muted-foreground text-sm">
        El acta es evidencia oficial y no admite cambios.
      </p>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Firmada el</dt>
          <dd>{formatMinutesDateTime(signature.signedAt)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Tamaño del PDF</dt>
          <dd>{formatMinutesFileSize(signature.sizeBytes)}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-muted-foreground">Hash SHA-256 del PDF</dt>
          <dd>
            <code className="bg-muted text-muted-foreground block rounded px-2 py-1 font-mono text-xs break-all">
              {signature.sha256}
            </code>
          </dd>
        </div>
      </dl>
    </section>
  );
}
