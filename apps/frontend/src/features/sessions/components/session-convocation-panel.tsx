import { useState } from 'react';
import type {
  ConvocationBlockReasonValue,
  ConvocationChangedFieldValue,
  ConvocationKindValue,
  ConvocationSummary,
  SessionConvocationOverview,
  SessionDto,
} from '@sigoa/shared';
import { AlertTriangle, Info } from 'lucide-react';
import { useReportBusy } from '@/components/common/form-busy-context';
import { Can } from '@/components/common/can';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { SheetBody, SheetFooter } from '@/components/ui/sheet';
import { useRestoreFocus } from '@/hooks/use-restore-focus';
import { useRetryConvocation } from '../hooks/use-retry-convocation';
import { useSessionConvocations } from '../hooks/use-session-convocations';
import { getConvocationErrorMessage } from '../lib/session-error-message';
import { ConvokeSessionDialog } from './convoke-session-dialog';

export interface SessionConvocationPanelProps {
  readonly session: SessionDto;
  readonly onClose: () => void;
}

const BLOCK_REASON_MESSAGES: Record<ConvocationBlockReasonValue, string> = {
  NO_LIST: 'La sesión no tiene una lista del Anexo 3 asignada.',
  NO_RECIPIENTS_WITH_EMAIL: 'Ninguna persona de la lista tiene correo registrado.',
  IN_THE_PAST: 'La fecha de la sesión ya pasó.',
  ALREADY_CONVOKED: 'La sesión ya fue convocada.',
  NOT_CONVOKED: 'La sesión aún no fue convocada.',
  UNCHANGED: 'La sesión no cambió desde la última convocatoria.',
  IN_PROGRESS: 'Hay un envío en curso. Espera a que termine.',
};

const CHANGED_FIELD_LABELS: Record<ConvocationChangedFieldValue, string> = {
  sessionDate: 'la fecha',
  startTime: 'la hora',
  modality: 'la modalidad',
  meetingUrl: 'el enlace de la reunión',
};

const KIND_LABELS: Record<ConvocationKindValue, string> = {
  CONVOCATION: 'Convocatoria',
  UPDATE: 'Actualización',
};

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'America/Lima',
});

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : DATE_TIME_FORMAT.format(date);
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function describeConvocationSummary(summary: ConvocationSummary): string {
  const parts = [
    plural(summary.sent, 'enviada', 'enviadas'),
    plural(summary.failed, 'fallida', 'fallidas'),
  ];
  if (summary.pending > 0) {
    parts.push(plural(summary.pending, 'pendiente', 'pendientes'));
  }
  parts.push(`${summary.withoutEmail} sin correo`);
  return parts.join(', ');
}

function joinFields(fields: readonly ConvocationChangedFieldValue[]): string {
  const labels = fields.map((field) => CHANGED_FIELD_LABELS[field]);
  if (labels.length <= 1) {
    return labels.join('');
  }
  return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`;
}

interface PanelContentProps {
  readonly overview: SessionConvocationOverview;
  readonly onOpenDialog: (kind: ConvocationKindValue, trigger: HTMLElement) => void;
}

function PanelContent({ overview, onOpenDialog }: PanelContentProps) {
  const retryMutation = useRetryConvocation();
  const { latest } = overview;
  const isConvoked = overview.status === 'CONVOKED';

  useReportBusy(retryMutation.isPending);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge
          status={isConvoked ? 'SENT' : 'PENDING'}
          label={isConvoked ? 'Convocada' : 'Sin convocar'}
        />
        {latest && (
          <span className="text-sm text-muted-foreground">
            {describeConvocationSummary(latest.summary)}
          </span>
        )}
      </div>

      {!isConvoked && overview.convokeBlockReason && (
        <Alert variant="warning">
          <Info className="size-4" />
          <AlertDescription>{BLOCK_REASON_MESSAGES[overview.convokeBlockReason]}</AlertDescription>
        </Alert>
      )}

      {isConvoked && overview.change.changed && (
        <Alert variant="warning">
          <AlertTriangle className="size-4" />
          <AlertDescription>
            <p>
              La sesión cambió desde la última convocatoria: {joinFields(overview.change.fields)}.
            </p>
            {!overview.canUpdate && overview.updateBlockReason && (
              <p className="mt-1">{BLOCK_REASON_MESSAGES[overview.updateBlockReason]}</p>
            )}
          </AlertDescription>
        </Alert>
      )}

      {overview.inProgress && (
        <Alert variant="default">
          <Info className="size-4" />
          <AlertDescription>
            Hay un envío en curso. Actualiza el estado en unos instantes.
          </AlertDescription>
        </Alert>
      )}

      {retryMutation.isError && (
        <Alert variant="danger">
          <AlertTriangle className="size-4" />
          <AlertDescription>{getConvocationErrorMessage(retryMutation.error)}</AlertDescription>
        </Alert>
      )}

      {latest && (
        <section aria-label="Estado por persona" className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">
            {KIND_LABELS[latest.kind]} · {formatDateTime(latest.createdAt)}
          </h3>
          <ul className="divide-y divide-border rounded-md border border-border">
            {latest.recipients.map((recipient) => (
              <li
                key={recipient.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <span className="text-foreground">{recipient.fullName}</span>
                <span className="flex items-center gap-2">
                  {recipient.failureReason && (
                    <span className="text-xs text-muted-foreground">
                      No se pudo entregar el correo.
                    </span>
                  )}
                  <StatusBadge status={recipient.status} />
                </span>
              </li>
            ))}
          </ul>
          <Can permission="sesion.editar" scope="GLOBAL">
            {overview.retryableCount > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={retryMutation.isPending || overview.inProgress}
                onClick={() => void retryMutation.mutateAsync(overview.sessionId).catch(() => {})}
              >
                {retryMutation.isPending
                  ? 'Reintentando…'
                  : `Reintentar envíos fallidos (${overview.retryableCount})`}
              </Button>
            )}
          </Can>
        </section>
      )}

      {overview.history.length > 0 && (
        <section aria-label="Historial de envíos" className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground">Historial</h3>
          <ul className="space-y-1 text-sm">
            {overview.history.map((item) => (
              <li key={item.id} className="rounded-md border border-border px-3 py-2">
                <span className="font-medium text-foreground">{KIND_LABELS[item.kind]}</span>
                <span className="text-muted-foreground">
                  {' '}
                  · {formatDateTime(item.createdAt)} · {item.createdByName ?? 'Usuario'} ·{' '}
                  {describeConvocationSummary(item.summary)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Can permission="sesion.editar" scope="GLOBAL">
        <div className="flex flex-wrap gap-2">
          {!isConvoked && (
            <Button
              type="button"
              disabled={!overview.canConvoke}
              onClick={(event) => onOpenDialog('CONVOCATION', event.currentTarget)}
            >
              Convocar por correo
            </Button>
          )}
          {isConvoked && overview.change.changed && (
            <Button
              type="button"
              disabled={!overview.canUpdate}
              onClick={(event) => onOpenDialog('UPDATE', event.currentTarget)}
            >
              Enviar actualización
            </Button>
          )}
        </div>
      </Can>
    </div>
  );
}

export function SessionConvocationPanel({ session, onClose }: SessionConvocationPanelProps) {
  const query = useSessionConvocations(session.id);
  const [dialogKind, setDialogKind] = useState<ConvocationKindValue | null>(null);
  const { remember, restore } = useRestoreFocus();
  const [status, setStatus] = useState<string | null>(null);

  function handleOpenDialog(kind: ConvocationKindValue, trigger: HTMLElement) {
    remember(trigger);
    setStatus(null);
    setDialogKind(kind);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SheetBody>
        {status && (
          <div
            role="status"
            className="mb-4 rounded-md border border-border bg-card px-4 py-3 text-sm text-card-foreground"
          >
            {status}
          </div>
        )}
        {query.isLoading ? (
          <p className="text-sm text-muted-foreground">Cargando convocatoria…</p>
        ) : query.isError ? (
          <Alert variant="danger">
            <AlertTriangle className="size-4" />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>{getConvocationErrorMessage(query.error)}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void query.refetch()}
              >
                Reintentar
              </Button>
            </AlertDescription>
          </Alert>
        ) : query.data ? (
          <>
            <PanelContent overview={query.data} onOpenDialog={handleOpenDialog} />
            <ConvokeSessionDialog
              open={dialogKind !== null}
              onOpenChange={(open) => {
                if (!open) {
                  setDialogKind(null);
                }
              }}
              sessionId={session.id}
              kind={dialogKind ?? 'CONVOCATION'}
              overview={query.data}
              onConvoked={(dto) => {
                setDialogKind(null);
                setStatus(
                  `${dto.kind === 'UPDATE' ? 'Actualización' : 'Convocatoria'} enviada: ${describeConvocationSummary(dto.summary)}.`,
                );
              }}
              onRestoreFocus={restore}
            />
          </>
        ) : null}
      </SheetBody>
      <SheetFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cerrar
        </Button>
      </SheetFooter>
    </div>
  );
}
