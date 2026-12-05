import { useId, useState } from 'react';
import {
  CONVOCATION_MESSAGE_MAX_LENGTH,
  type ConvocationKindValue,
  type SessionConvocationDto,
  type SessionConvocationOverview,
} from '@sigoa/shared';
import { AlertTriangle, Info } from 'lucide-react';
import { FormDialog } from '@/components/common/form-dialog';
import { useReportBusy } from '@/components/common/form-busy-context';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useConvokeSession } from '../hooks/use-convoke-session';
import { getConvocationErrorMessage } from '../lib/session-error-message';
import { SESSION_MODALITY_LABELS, formatSessionDate } from '../lib/session-labels';

export interface ConvokeSessionDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly sessionId: string;
  readonly kind: ConvocationKindValue;
  readonly overview: SessionConvocationOverview;
  readonly onConvoked: (dto: SessionConvocationDto) => void;
  readonly onRestoreFocus?: () => void;
}

const COUNT_FORMAT = new Intl.NumberFormat('es-PE');

function peopleLabel(count: number): string {
  return count === 1 ? '1 persona' : `${COUNT_FORMAT.format(count)} personas`;
}

interface ConvokeSessionFormProps extends Omit<ConvokeSessionDialogProps, 'open' | 'onOpenChange'> {
  readonly onCancel: () => void;
}

function ConvokeSessionForm({
  sessionId,
  kind,
  overview,
  onConvoked,
  onCancel,
}: ConvokeSessionFormProps) {
  const messageId = useId();
  const counterId = useId();
  const [message, setMessage] = useState('');
  const mutation = useConvokeSession();
  const isUpdate = kind === 'UPDATE';
  const { preview, eligibility } = overview;
  const showsLink = preview.modality !== 'IN_PERSON' && preview.meetingUrl !== null;
  const hasRecordingNote = preview.modality !== 'IN_PERSON';

  useReportBusy(mutation.isPending);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = message.trim();
    try {
      const dto = await mutation.mutateAsync({
        sessionId,
        data: { kind, message: trimmed === '' ? null : trimmed },
      });
      onConvoked(dto);
    } catch {
      // El error queda en mutation.error para mostrarlo en la alerta.
    }
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      aria-label={isUpdate ? 'Enviar actualización' : 'Convocar por correo'}
      className="space-y-4"
    >
      <p className="text-sm text-foreground">
        {isUpdate
          ? `Se enviará la actualización de la sesión a ${peopleLabel(eligibility.withEmailCount)} de la lista, con un correo individual para cada una.`
          : `Se enviará un correo individual a ${peopleLabel(eligibility.withEmailCount)} de la lista.`}
      </p>

      {eligibility.withoutEmail.length > 0 && (
        <Alert variant="warning">
          <AlertTriangle className="size-4" />
          <AlertDescription>
            <p>
              {eligibility.withoutEmail.length === 1
                ? '1 persona no tiene correo registrado y no recibirá el mensaje:'
                : `${eligibility.withoutEmail.length} personas no tienen correo registrado y no recibirán el mensaje:`}
            </p>
            <ul className="mt-1 list-disc pl-5">
              {eligibility.withoutEmail.map((person) => (
                <li key={person.listMemberId}>{person.fullName}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md border border-border bg-muted/40 p-3 text-sm">
        <dt className="font-medium text-foreground">Fecha</dt>
        <dd className="text-foreground">{formatSessionDate(preview.sessionDate)}</dd>
        <dt className="font-medium text-foreground">Hora</dt>
        <dd className="text-foreground">{preview.startTime}</dd>
        <dt className="font-medium text-foreground">Modalidad</dt>
        <dd className="text-foreground">{SESSION_MODALITY_LABELS[preview.modality]}</dd>
        {showsLink && (
          <>
            <dt className="font-medium text-foreground">Enlace</dt>
            <dd className="break-all text-foreground">{preview.meetingUrl}</dd>
          </>
        )}
      </dl>

      {hasRecordingNote && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          El enlace de grabación nunca se incluye en el correo.
        </p>
      )}

      <div className="space-y-1.5">
        <Label htmlFor={messageId}>Mensaje adicional (opcional)</Label>
        <Textarea
          id={messageId}
          value={message}
          maxLength={CONVOCATION_MESSAGE_MAX_LENGTH}
          disabled={mutation.isPending}
          aria-describedby={counterId}
          onChange={(event) => setMessage(event.target.value)}
        />
        <p id={counterId} className="text-right text-xs text-muted-foreground">
          {message.length}/{CONVOCATION_MESSAGE_MAX_LENGTH}
        </p>
      </div>

      {mutation.isError && (
        <Alert variant="danger">
          <AlertTriangle className="size-4" />
          <AlertDescription>{getConvocationErrorMessage(mutation.error)}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending
            ? 'Enviando…'
            : isUpdate
              ? 'Enviar actualización'
              : 'Enviar convocatoria'}
        </Button>
      </div>
    </form>
  );
}

export function ConvokeSessionDialog({
  open,
  onOpenChange,
  onRestoreFocus,
  ...rest
}: ConvokeSessionDialogProps) {
  const isUpdate = rest.kind === 'UPDATE';
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={isUpdate ? 'Enviar actualización' : 'Convocar por correo'}
      description={
        isUpdate
          ? 'Avisa a las personas de la lista que la sesión cambió.'
          : 'Invita por correo a las personas de la lista del Anexo 3 de esta sesión.'
      }
      size="md"
      onRestoreFocus={onRestoreFocus}
    >
      {open ? <ConvokeSessionForm {...rest} onCancel={() => onOpenChange(false)} /> : null}
    </FormDialog>
  );
}
