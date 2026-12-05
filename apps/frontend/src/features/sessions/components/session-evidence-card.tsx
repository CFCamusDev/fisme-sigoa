import { useId } from 'react';
import type { SessionEvidenceDto } from '@sigoa/shared';
import { FileText, Link as LinkIcon } from 'lucide-react';
import { Can } from '@/components/common/can';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import {
  EVIDENCE_KIND_LABELS,
  formatEvidenceDate,
  formatEvidenceSize,
  linkHostLabel,
} from '../lib/session-evidence-labels';

export interface SessionEvidenceCardProps {
  readonly evidence: SessionEvidenceDto;
  readonly onDelete: (evidence: SessionEvidenceDto) => void;
}

export function SessionEvidenceCard({ evidence, onDelete }: SessionEvidenceCardProps) {
  const uid = useId();
  const frozenReasonId = `${uid}-frozen-reason`;
  const isLink = evidence.kind === 'LINK';
  const isPdf = evidence.mimeType === 'application/pdf';
  const label = isLink ? linkHostLabel(evidence.url) : (evidence.fileName ?? evidence.description);
  const details = [
    EVIDENCE_KIND_LABELS[evidence.kind],
    evidence.sizeBytes === null ? null : formatEvidenceSize(evidence.sizeBytes),
    formatEvidenceDate(evidence.createdAt),
  ]
    .filter((part): part is string => part !== null)
    .join(' · ');

  return (
    <li className="flex flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground">
      <a
        href={evidence.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Abrir ${label} en una pestaña nueva`}
        className="flex h-36 items-center justify-center bg-muted text-muted-foreground"
      >
        {isLink ? (
          <LinkIcon aria-hidden="true" className="size-12" />
        ) : isPdf ? (
          <FileText aria-hidden="true" className="size-12" />
        ) : (
          <img
            src={evidence.url}
            alt={evidence.description}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        )}
      </a>
      <div className="flex flex-1 flex-col gap-1 p-3 text-sm">
        <div className="flex items-start justify-between gap-2">
          <p className="font-medium text-foreground">{evidence.description}</p>
          {evidence.frozen && <StatusBadge status="CLOSED" label="En acta" className="shrink-0" />}
        </div>
        <p className="break-all text-xs text-muted-foreground">{label}</p>
        <p className="text-xs text-muted-foreground">{details}</p>
        <Can permission="sesion.editar" scope="GLOBAL">
          <div className="mt-2 flex flex-col gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              aria-label={`Eliminar evidencia ${label}`}
              aria-disabled={evidence.frozen ? 'true' : undefined}
              aria-describedby={evidence.frozen ? frozenReasonId : undefined}
              onClick={() => {
                if (!evidence.frozen) {
                  onDelete(evidence);
                }
              }}
            >
              Eliminar
            </Button>
            {evidence.frozen && (
              <p id={frozenReasonId} className="text-xs text-muted-foreground">
                La evidencia forma parte de un acta en revisión o firmada
              </p>
            )}
          </div>
        </Can>
      </div>
    </li>
  );
}
