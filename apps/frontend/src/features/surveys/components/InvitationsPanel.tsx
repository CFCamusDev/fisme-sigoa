import { useState } from 'react';
import type {
  InvitationsBatchResult,
  InvitationDto,
  InvitationStatusValue,
  SurveyStatusValue,
} from '@sigoa/shared';
import { Mail, RefreshCw, Ban } from 'lucide-react';
import { Can } from '@/components/common/can';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useSurveyInvitations } from '../hooks/use-invitations';
import { useResendInvitations } from '../hooks/use-resend-invitations';
import { useRevokeInvitation } from '../hooks/use-revoke-invitation';
import { useSendInvitations } from '../hooks/use-send-invitations';
import { getSurveyErrorMessage } from '../lib/survey-error-message';

const PAGE_SIZE = 20;

const dateFormatter = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Lima',
});

function formatInvitationDate(iso: string | null): string {
  if (!iso) {
    return '—';
  }
  return dateFormatter.format(new Date(iso));
}

export interface InvitationsPanelProps {
  readonly surveyId: string;
  readonly surveyStatus: SurveyStatusValue;
}

export function InvitationsPanel({ surveyId, surveyStatus }: InvitationsPanelProps) {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<InvitationStatusValue | ''>('');
  const [batchSummary, setBatchSummary] = useState<{
    action: 'send' | 'resend';
    result: InvitationsBatchResult;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [revokingTarget, setRevokingTarget] = useState<InvitationDto | null>(null);

  const listQuery = useSurveyInvitations(surveyId, {
    page,
    pageSize: PAGE_SIZE,
    status: statusFilter === '' ? undefined : statusFilter,
  });
  const sendMutation = useSendInvitations(surveyId);
  const resendMutation = useResendInvitations(surveyId);
  const revokeMutation = useRevokeInvitation(surveyId);

  const isPublished = surveyStatus === 'PUBLISHED';

  async function handleSend() {
    if (sendMutation.isPending) {
      return;
    }
    setActionError(null);
    try {
      const result = await sendMutation.mutateAsync();
      setBatchSummary({ action: 'send', result });
    } catch (error) {
      setActionError(getSurveyErrorMessage(error));
    }
  }

  async function handleResend() {
    if (resendMutation.isPending) {
      return;
    }
    setActionError(null);
    try {
      const result = await resendMutation.mutateAsync();
      setBatchSummary({ action: 'resend', result });
    } catch (error) {
      setActionError(getSurveyErrorMessage(error));
    }
  }

  async function handleConfirmRevoke() {
    if (!revokingTarget || revokeMutation.isPending) {
      return;
    }
    setActionError(null);
    try {
      await revokeMutation.mutateAsync(revokingTarget.id);
      setRevokingTarget(null);
    } catch (error) {
      setActionError(getSurveyErrorMessage(error));
    }
  }

  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`inv-status-${surveyId}`} className="text-sm font-medium">
            Estado
          </label>
          <select
            id={`inv-status-${surveyId}`}
            aria-label="Filtrar invitaciones por estado"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as InvitationStatusValue | '');
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          >
            <option value="">Todos los estados</option>
            <option value="PENDING">Pendiente</option>
            <option value="SENT">Enviada</option>
            <option value="ANSWERED">Respondida</option>
            <option value="EXPIRED">Expirada</option>
            <option value="REVOKED">Revocada</option>
          </select>
        </div>

        {isPublished && (
          <div className="flex flex-wrap items-center gap-2">
            <Can permission="invitacion.enviar" scope="GLOBAL">
              <Button
                type="button"
                size="sm"
                disabled={sendMutation.isPending}
                onClick={() => void handleSend()}
              >
                <Mail className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {sendMutation.isPending ? 'Enviando…' : 'Enviar invitaciones'}
              </Button>
            </Can>
            <Can permission="invitacion.reenviar" scope="GLOBAL">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={resendMutation.isPending}
                onClick={() => void handleResend()}
              >
                <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {resendMutation.isPending ? 'Reenviando…' : 'Reenviar a pendientes'}
              </Button>
            </Can>
          </div>
        )}
      </div>

      {actionError && (
        <Alert variant="danger">
          <AlertTitle>Error en invitaciones</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}

      {batchSummary && (
        <Alert variant={batchSummary.result.failed > 0 ? 'warning' : 'default'}>
          <AlertTitle>
            {batchSummary.action === 'send'
              ? 'Resultado del envío de invitaciones'
              : 'Resultado del reenvío a pendientes'}
          </AlertTitle>
          <AlertDescription>
            {batchSummary.action === 'send'
              ? `Creadas: ${batchSummary.result.created} · Ya invitadas: ${batchSummary.result.skippedExisting} · Sin correo: ${batchSummary.result.withoutEmail} · Fallidas: ${batchSummary.result.failed}`
              : `Rotadas: ${batchSummary.result.rotated} · Omitidas: ${batchSummary.result.skipped} · Sin correo: ${batchSummary.result.withoutEmail} · Fallidas: ${batchSummary.result.failed}`}
          </AlertDescription>
        </Alert>
      )}

      {listQuery.isLoading ? (
        <LoadingState message="Cargando invitaciones…" />
      ) : listQuery.isError ? (
        <ErrorState
          title="No se pudieron cargar las invitaciones"
          message={getSurveyErrorMessage(listQuery.error)}
          onRetry={() => void listQuery.refetch()}
        />
      ) : !listQuery.data || listQuery.data.items.length === 0 ? (
        <EmptyState
          title="Aún no hay invitaciones"
          description="Envía invitaciones para generar enlaces únicos para cada constituyente con correo."
        />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th scope="col" className="px-3 py-2 font-medium">
                    Destinatario
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Estado
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Vencimiento
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Último envío
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {listQuery.data.items.map((item) => {
                  const canRevoke = item.status === 'PENDING' || item.status === 'SENT';
                  return (
                    <tr key={item.id} className="border-b border-border last:border-b-0">
                      <td className="px-3 py-2 font-medium text-card-foreground">
                        {item.fullName}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge status={item.status} />
                        {item.answeredAt && item.status !== 'ANSWERED' && (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Respondió el {formatInvitationDate(item.answeredAt)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {formatInvitationDate(item.expiresAt)}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {formatInvitationDate(item.sentAt)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {canRevoke ? (
                          <Can permission="invitacion.revocar" scope="GLOBAL">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={revokeMutation.isPending}
                              onClick={() => setRevokingTarget(item)}
                            >
                              <Ban className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                              Revocar
                            </Button>
                          </Can>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border pt-3 text-sm text-muted-foreground">
              <span>
                Página {page} de {totalPages} ({total} invitaciones)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={revokingTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRevokingTarget(null);
          }
        }}
        title="Revocar invitación"
        description={
          revokingTarget
            ? `¿Deseas revocar la invitación de ${revokingTarget.fullName}? Su enlace dejará de funcionar de inmediato.`
            : ''
        }
        confirmLabel="Revocar"
        pendingLabel="Revocando…"
        tone="destructive"
        isPending={revokeMutation.isPending}
        onConfirm={() => void handleConfirmRevoke()}
      />
    </div>
  );
}
