import { Link } from '@tanstack/react-router';
import { Info } from 'lucide-react';
import type { MinutesDto } from '@sigoa/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

export interface MinutesCorrectionNoticeProps {
  readonly minutes: MinutesDto;
}

const LINK_CLASS = 'text-primary underline underline-offset-2';

/**
 * Avisos de corrección (HU-046, CA2): una corrección enlaza a su original y muestra el motivo; una
 * original enlaza a su corrección, anulada o en curso. No muestra nada si el acta no interviene.
 */
export function MinutesCorrectionNotice({ minutes }: MinutesCorrectionNoticeProps) {
  const { correctedMinutesId, correctionReason, replacedByMinutesId, sessionId } = minutes;

  return (
    <>
      {correctedMinutesId && (
        <Alert className="border-border bg-muted text-muted-foreground">
          <Info aria-hidden="true" />
          <AlertTitle className="text-foreground">Acta de corrección</AlertTitle>
          <AlertDescription className="space-y-1">
            {correctionReason && (
              <p>
                <span className="font-medium">Motivo:</span> {correctionReason}
              </p>
            )}
            <p>
              Corrige un acta firmada.{' '}
              <Link
                to="/sesiones/$sessionId/acta"
                params={{ sessionId }}
                search={{ acta: correctedMinutesId }}
                className={LINK_CLASS}
              >
                Ver el acta original
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      )}
      {replacedByMinutesId && (
        <Alert className="border-border bg-muted text-muted-foreground">
          <Info aria-hidden="true" />
          <AlertTitle className="text-foreground">
            {minutes.status === 'VOIDED'
              ? 'Acta anulada, reemplazada por una corrección'
              : 'Hay un acta de corrección en curso'}
          </AlertTitle>
          <AlertDescription>
            <p>
              {minutes.status === 'VOIDED'
                ? 'Su contenido no cambió; se conserva como evidencia.'
                : 'Esta acta seguirá firmada hasta que se firme la corrección.'}{' '}
              <Link
                to="/sesiones/$sessionId/acta"
                params={{ sessionId }}
                search={{ acta: replacedByMinutesId }}
                className={LINK_CLASS}
              >
                Ver el acta de corrección
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      )}
    </>
  );
}
