import type { SessionEvidenceDto } from '@sigoa/shared';
import { FileText } from 'lucide-react';
import { Can } from '@/components/common/can';
import { Button } from '@/components/ui/button';
import {
  EVIDENCE_KIND_LABELS,
  formatEvidenceDate,
  formatEvidenceSize,
} from '../lib/session-evidence-labels';

export interface SessionEvidenceCardProps {
  readonly evidence: SessionEvidenceDto;
  readonly onDelete: (evidence: SessionEvidenceDto) => void;
}

export function SessionEvidenceCard({ evidence, onDelete }: SessionEvidenceCardProps) {
  const isPdf = evidence.mimeType === 'application/pdf';
  return (
    <li className="flex flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground">
      <a
        href={evidence.url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Abrir ${evidence.fileName} en una pestaña nueva`}
        className="flex h-36 items-center justify-center bg-muted text-muted-foreground"
      >
        {isPdf ? (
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
        <p className="break-all text-xs text-muted-foreground">{evidence.fileName}</p>
        <p className="text-xs text-muted-foreground">
          {EVIDENCE_KIND_LABELS[evidence.kind]} · {formatEvidenceSize(evidence.sizeBytes)} ·{' '}
          {formatEvidenceDate(evidence.createdAt)}
        </p>
        <Can permission="sesion.editar" scope="GLOBAL">
          <div className="mt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Eliminar evidencia ${evidence.fileName}`}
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
