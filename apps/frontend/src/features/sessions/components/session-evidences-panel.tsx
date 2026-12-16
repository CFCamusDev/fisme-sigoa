import { useId, useRef, useState, type ChangeEvent } from 'react';
import {
  EVIDENCE_DESCRIPTION_MAX_LENGTH,
  EVIDENCE_MAX_PER_SESSION,
  type FileEvidenceKind,
  type SessionDto,
  type SessionEvidenceDto,
} from '@sigoa/shared';
import { CircleAlert, Info } from 'lucide-react';
import { Can } from '@/components/common/can';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { useReportBusy } from '@/components/common/form-busy-context';
import { LoadingState } from '@/components/common/loading-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { SheetBody, SheetFooter } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { useAddSessionEvidenceLink } from '../hooks/use-add-session-evidence-link';
import { useDeleteSessionEvidence } from '../hooks/use-delete-session-evidence';
import { useSessionEvidences } from '../hooks/use-session-evidences';
import { useUploadSessionEvidence } from '../hooks/use-upload-session-evidence';
import {
  EVIDENCE_KIND_LABELS,
  EVIDENCE_KIND_OPTIONS,
  SESSION_EVIDENCE_FREEZE_NOTICE,
  isKindCompatible,
  suggestEvidenceKind,
  validateEvidenceFile,
  validateEvidenceLink,
} from '../lib/session-evidence-labels';
import { getSessionErrorMessage } from '../lib/session-error-message';
import { SessionEvidenceCard } from './session-evidence-card';

export interface SessionEvidencesPanelProps {
  readonly session: SessionDto;
  readonly onClose: () => void;
}

export function SessionEvidencesPanel({ session, onClose }: SessionEvidencesPanelProps) {
  const uid = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const evidencesQuery = useSessionEvidences(session.id);
  const uploadMutation = useUploadSessionEvidence();
  const deleteMutation = useDeleteSessionEvidence();
  const linkMutation = useAddSessionEvidenceLink();

  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<FileEvidenceKind>('PHOTO');
  const [description, setDescription] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkDescription, setLinkDescription] = useState('');
  const [linkUrlError, setLinkUrlError] = useState<string | null>(null);
  const [linkDescriptionError, setLinkDescriptionError] = useState<string | null>(null);
  const [linkServerError, setLinkServerError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<SessionEvidenceDto | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useReportBusy(uploadMutation.isPending || deleteMutation.isPending || linkMutation.isPending);

  const items = evidencesQuery.data?.items ?? [];
  const limitReached = items.length >= EVIDENCE_MAX_PER_SESSION;

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null;
    setFile(selected);
    setFileError(selected ? validateEvidenceFile(selected) : null);
    setServerError(null);
    setStatus(null);
    if (selected) {
      setKind(suggestEvidenceKind(selected.type));
    }
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (uploadMutation.isPending) {
      return;
    }
    setServerError(null);
    setStatus(null);
    const fileProblem = validateEvidenceFile(file);
    const trimmed = description.trim();
    const descriptionProblem = trimmed.length === 0 ? 'La descripción es obligatoria.' : null;
    setFileError(fileProblem);
    setDescriptionError(descriptionProblem);
    if (fileProblem || descriptionProblem || !file) {
      return;
    }
    if (!isKindCompatible(kind, file.type)) {
      setFileError('El tipo de evidencia no coincide con el archivo elegido.');
      return;
    }
    try {
      await uploadMutation.mutateAsync({
        sessionId: session.id,
        file,
        kind,
        description: trimmed,
      });
      setFile(null);
      setDescription('');
      setKind('PHOTO');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setStatus('La evidencia se subió correctamente.');
    } catch (error) {
      setServerError(getSessionErrorMessage(error));
    }
  }

  async function handleLinkSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (linkMutation.isPending) {
      return;
    }
    setLinkServerError(null);
    setStatus(null);
    const urlProblem = validateEvidenceLink(linkUrl);
    const descriptionProblem =
      linkDescription.trim().length === 0 ? 'La descripción es obligatoria.' : null;
    setLinkUrlError(urlProblem);
    setLinkDescriptionError(descriptionProblem);
    if (urlProblem || descriptionProblem) {
      return;
    }
    try {
      await linkMutation.mutateAsync({
        sessionId: session.id,
        url: linkUrl.trim(),
        description: linkDescription.trim(),
      });
      setLinkUrl('');
      setLinkDescription('');
      setStatus('El enlace se registró correctamente.');
    } catch (error) {
      setLinkServerError(getSessionErrorMessage(error));
    }
  }

  async function handleConfirmDelete() {
    if (!toDelete) {
      return;
    }
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync({ sessionId: session.id, evidenceId: toDelete.id });
      setToDelete(null);
      setStatus('La evidencia se eliminó.');
    } catch (error) {
      setDeleteError(getSessionErrorMessage(error));
      const apiErr = error as { status?: number } | null;
      if (apiErr?.status === 409) {
        void evidencesQuery.refetch();
      }
    }
  }

  const fileId = `${uid}-file`;
  const kindId = `${uid}-kind`;
  const descriptionId = `${uid}-description`;
  const fileErrorId = `${uid}-file-error`;
  const descriptionErrorId = `${uid}-description-error`;
  const uploading = uploadMutation.isPending;
  const linking = linkMutation.isPending;
  const linkUrlId = `${uid}-link-url`;
  const linkDescriptionId = `${uid}-link-description`;
  const linkUrlErrorId = `${uid}-link-url-error`;
  const linkDescriptionErrorId = `${uid}-link-description-error`;

  return (
    <div className="space-y-5">
      <SheetBody>
        {status && (
          <div
            role="status"
            className="rounded-md border border-border bg-card px-4 py-3 text-sm text-card-foreground"
          >
            {status}
          </div>
        )}

        <Can permission="sesion.editar" scope="GLOBAL">
          <form
            onSubmit={handleSubmit}
            noValidate
            aria-label="Subir evidencia"
            className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
          >
            {serverError && (
              <Alert variant="danger">
                <CircleAlert aria-hidden="true" />
                <AlertDescription>{serverError}</AlertDescription>
              </Alert>
            )}
            {limitReached && (
              <Alert variant="danger">
                <CircleAlert aria-hidden="true" />
                <AlertDescription>
                  La sesión alcanzó el máximo de {EVIDENCE_MAX_PER_SESSION} evidencias.
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={fileId}>Archivo</Label>
              <Input
                ref={fileInputRef}
                id={fileId}
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                onChange={handleFileChange}
                aria-invalid={!!fileError}
                aria-describedby={fileError ? fileErrorId : undefined}
              />
              <p className="text-xs text-muted-foreground">JPG, PNG o PDF, máximo 10 MB.</p>
              {fileError && (
                <p id={fileErrorId} role="alert" className="text-sm text-danger">
                  {fileError}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={kindId}>Tipo de evidencia</Label>
              <Select
                id={kindId}
                value={kind}
                onChange={(event) => setKind(event.target.value as FileEvidenceKind)}
              >
                {EVIDENCE_KIND_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {EVIDENCE_KIND_LABELS[option]}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={descriptionId}>Descripción</Label>
              <Textarea
                id={descriptionId}
                value={description}
                maxLength={EVIDENCE_DESCRIPTION_MAX_LENGTH}
                rows={3}
                onChange={(event) => {
                  setDescription(event.target.value);
                  setDescriptionError(null);
                }}
                aria-invalid={!!descriptionError}
                aria-describedby={descriptionError ? descriptionErrorId : undefined}
              />
              <p className="text-xs text-muted-foreground">
                {description.length} / {EVIDENCE_DESCRIPTION_MAX_LENGTH}
              </p>
              {descriptionError && (
                <p id={descriptionErrorId} role="alert" className="text-sm text-danger">
                  {descriptionError}
                </p>
              )}
            </div>

            <Button type="submit" disabled={uploading || limitReached}>
              {uploading ? 'Subiendo…' : 'Subir evidencia'}
            </Button>
          </form>

          <form
            onSubmit={handleLinkSubmit}
            noValidate
            aria-label="Agregar enlace"
            className="mt-4 space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
          >
            {linkServerError && (
              <Alert variant="danger">
                <CircleAlert aria-hidden="true" />
                <AlertDescription>{linkServerError}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-1.5">
              <Label htmlFor={linkUrlId}>Enlace</Label>
              <Input
                id={linkUrlId}
                type="url"
                inputMode="url"
                placeholder="https://"
                value={linkUrl}
                onChange={(event) => {
                  setLinkUrl(event.target.value);
                  setLinkUrlError(null);
                }}
                aria-invalid={!!linkUrlError}
                aria-describedby={linkUrlError ? linkUrlErrorId : undefined}
              />
              {linkUrlError && (
                <p id={linkUrlErrorId} role="alert" className="text-sm text-danger">
                  {linkUrlError}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={linkDescriptionId}>Descripción del enlace</Label>
              <Textarea
                id={linkDescriptionId}
                value={linkDescription}
                maxLength={EVIDENCE_DESCRIPTION_MAX_LENGTH}
                rows={2}
                onChange={(event) => {
                  setLinkDescription(event.target.value);
                  setLinkDescriptionError(null);
                }}
                aria-invalid={!!linkDescriptionError}
                aria-describedby={linkDescriptionError ? linkDescriptionErrorId : undefined}
              />
              {linkDescriptionError && (
                <p id={linkDescriptionErrorId} role="alert" className="text-sm text-danger">
                  {linkDescriptionError}
                </p>
              )}
            </div>

            <Button type="submit" disabled={linking || limitReached}>
              {linking ? 'Guardando…' : 'Agregar enlace'}
            </Button>
          </form>
        </Can>

        <section aria-label="Evidencias de la sesión" className="mt-5 space-y-3">
          <Alert>
            <Info aria-hidden="true" />
            <AlertDescription>{SESSION_EVIDENCE_FREEZE_NOTICE}</AlertDescription>
          </Alert>
          {evidencesQuery.isLoading ? (
            <LoadingState message="Cargando evidencias…" />
          ) : evidencesQuery.isError ? (
            <ErrorState
              message={getSessionErrorMessage(evidencesQuery.error)}
              onRetry={() => void evidencesQuery.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title="Sin evidencias"
              description="Aún no se subieron fotos, capturas ni documentos de esta sesión."
            />
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {items.map((evidence) => (
                <SessionEvidenceCard
                  key={evidence.id}
                  evidence={evidence}
                  onDelete={(target) => {
                    setDeleteError(null);
                    setToDelete(target);
                  }}
                />
              ))}
            </ul>
          )}
        </section>
      </SheetBody>
      <SheetFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cerrar
        </Button>
      </SheetFooter>

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) {
            setToDelete(null);
          }
        }}
        title="Eliminar evidencia"
        description={
          toDelete
            ? `Se eliminará «${toDelete.description}» de forma definitiva. Esta acción no se puede deshacer.`
            : ''
        }
        confirmLabel="Eliminar"
        pendingLabel="Eliminando…"
        tone="destructive"
        isPending={deleteMutation.isPending}
        error={deleteError}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
