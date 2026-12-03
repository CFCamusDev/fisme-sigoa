import type { SessionEvidenceDto } from '@sigoa/shared';
import { FileText, Link as LinkIcon } from 'lucide-react';
import { Can } from '@/components/common/can';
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
        <p className="font-medium text-foreground">{evidence.description}</p>
        <p className="break-all text-xs text-muted-foreground">{label}</p>
        <p className="text-xs text-muted-foreground">{details}</p>
        <Can permission="sesion.editar" scope="GLOBAL">
          <div className="mt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Eliminar evidencia ${label}`}
              onClick={() => onDelete(evidence)}
            >
              Eliminar
            </Button>
          </div>
        </Can>
      </div>
    </li>
  );
}
