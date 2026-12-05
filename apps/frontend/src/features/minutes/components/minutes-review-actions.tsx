import { returnMinutesToDraftBodySchema, type MinutesDto } from '@sigoa/shared';
import { RotateCcw, Send, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Can } from '@/components/common/can';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { usePermission } from '@/hooks/use-permission';
import { readableApiMessage } from '@/lib/validation-errors';
import { useReturnMinutesToDraft } from '../hooks/use-return-minutes-to-draft';
import { useSubmitMinutesForReview } from '../hooks/use-submit-minutes-for-review';
import { getMinutesErrorMessage } from '../lib/minutes-error-message';

export interface MinutesReviewActionsProps {
  readonly minutes: MinutesDto;
  readonly disabled?: boolean;
}

function resolveReviewErrorMessage(error: unknown): string {
  if (error && typeof error === 'object') {
    const status = (error as { status?: number }).status;
    if (status === 404) {
      return 'El acta cambió; revisa su estado y vuelve a intentarlo.';
    }
    if (status === 409) {
      const serverMessage = readableApiMessage(error, '');
      if (
        serverMessage &&
        (serverMessage.includes('Comité') ||
          serverMessage.includes('cerrado') ||
          serverMessage.includes('anulado'))
      ) {
        return serverMessage;
      }
      return 'El acta cambió; revisa su estado y vuelve a intentarlo.';
    }
  }
  return getMinutesErrorMessage(error);
}

/**
 * Barra de acciones de revisión del acta (HU-044): «Enviar a revisión» en Borrador y
 * «Devolver a Borrador» con diálogo de comentario obligatorio En revisión.
 */
export function MinutesReviewActions({ minutes, disabled = false }: MinutesReviewActionsProps) {
  const submitMutation = useSubmitMinutesForReview(minutes.sessionId);
  const returnMutation = useReturnMinutesToDraft(minutes.sessionId);
  const [returnOpen, setReturnOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const returnButtonRef = useRef<HTMLButtonElement>(null);
  const wasDialogOpen = useRef(false);
  const commentId = useId();
  const commentErrorId = useId();
  const committeeNoticeId = useId();
  const { allowed: canViewCommittee } = usePermission('comite.ver', 'GLOBAL');
  // El servidor calcula el motivo con la misma regla que valida el envío (HU-092, RF-044, RS-034).
  const committeeMissing =
    minutes.status === 'DRAFT' && minutes.submitBlockers.includes('COMMITTEE_MISSING');

  useEffect(() => {
    if (wasDialogOpen.current && !returnOpen) {
      returnButtonRef.current?.focus();
    }
    wasDialogOpen.current = returnOpen;
  }, [returnOpen]);

  const handleSubmitForReview = () => {
    setActionError(null);
    submitMutation.mutate(
      {
        minutesId: minutes.id,
        body: { expectedUpdatedAt: minutes.updatedAt },
      },
      {
        onError: (error) => {
          setActionError(resolveReviewErrorMessage(error));
        },
      },
    );
  };

  const handleOpenReturnDialog = () => {
    setActionError(null);
    setComment('');
    setCommentError(null);
    setReturnOpen(true);
  };

  const handleConfirmReturn = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = returnMinutesToDraftBodySchema.safeParse({
      expectedUpdatedAt: minutes.updatedAt,
      comment,
    });
    if (!parsed.success) {
      setCommentError(
        parsed.error.issues[0]?.message ?? 'El comentario de devolución es obligatorio.',
      );
      return;
    }
    setCommentError(null);
    setActionError(null);
    returnMutation.mutate(
      {
        minutesId: minutes.id,
        body: parsed.data,
      },
      {
        onSuccess: () => {
          setReturnOpen(false);
          setComment('');
        },
        onError: (error) => {
          setReturnOpen(false);
          setActionError(resolveReviewErrorMessage(error));
        },
      },
    );
  };

  if (minutes.status !== 'DRAFT' && minutes.status !== 'IN_REVIEW') {
    return null;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {minutes.status === 'DRAFT' && (
          <Can permission="acta.enviar_revision" scope="GLOBAL">
            <Button
              type="button"
              disabled={disabled || submitMutation.isPending || committeeMissing}
              aria-busy={submitMutation.isPending}
              aria-describedby={committeeMissing ? committeeNoticeId : undefined}
              onClick={handleSubmitForReview}
            >
              <Send className="size-4" aria-hidden="true" />
              <span>{submitMutation.isPending ? 'Enviando a revisión…' : 'Enviar a revisión'}</span>
            </Button>
          </Can>
        )}

        {minutes.status === 'IN_REVIEW' && (
          <Can permission="acta.editar" scope="GLOBAL">
            <Button
              ref={returnButtonRef}
              type="button"
              variant="outline"
              disabled={disabled || returnMutation.isPending}
              aria-busy={returnMutation.isPending}
              onClick={handleOpenReturnDialog}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>Devolver a Borrador</span>
            </Button>
          </Can>
        )}
      </div>

      {committeeMissing && (
        <Can permission="acta.enviar_revision" scope="GLOBAL">
          <Alert variant="warning" id={committeeNoticeId}>
            <TriangleAlert className="size-4" aria-hidden="true" />
            <AlertDescription>
              No hay un Comité de Calidad vigente en la fecha de la sesión.{' '}
              {canViewCommittee ? (
                <a href="/comite-calidad" className="font-medium underline underline-offset-2">
                  Ir a Comité de Calidad
                </a>
              ) : (
                'Pide a quien administra el Comité de Calidad que lo registre.'
              )}
            </AlertDescription>
          </Alert>
        </Can>
      )}

      {actionError && (
        <Alert variant="danger" role="alert">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Devolver acta a Borrador</DialogTitle>
            <DialogDescription>
              Indica el motivo o las correcciones necesarias antes de volver a enviar el acta a
              revisión.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmReturn} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={commentId}>Comentario de devolución</Label>
              <Textarea
                id={commentId}
                value={comment}
                onChange={(event) => {
                  setComment(event.target.value);
                  if (commentError) {
                    setCommentError(null);
                  }
                }}
                maxLength={1000}
                rows={4}
                placeholder="Describe qué debe corregirse en el acta…"
                aria-invalid={Boolean(commentError)}
                aria-describedby={commentError ? commentErrorId : undefined}
              />
              {commentError && (
                <p id={commentErrorId} role="alert" className="text-destructive text-sm">
                  {commentError}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setReturnOpen(false)}
                disabled={returnMutation.isPending}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={returnMutation.isPending}
                aria-busy={returnMutation.isPending}
              >
                {returnMutation.isPending ? 'Devolviendo…' : 'Confirmar devolución'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
