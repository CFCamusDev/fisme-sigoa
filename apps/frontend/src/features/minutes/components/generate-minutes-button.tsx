import { useEffect, useRef } from 'react';
import { FilePlus2 } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useGenerateMinutes } from '../hooks/use-generate-minutes';
import { getMinutesErrorMessage } from '../lib/minutes-error-message';

export interface GenerateMinutesButtonProps {
  readonly sessionId: string;
}

/** Acción «Generar acta» (HU-042): se deshabilita mientras la generación está en vuelo. */
export function GenerateMinutesButton({ sessionId }: GenerateMinutesButtonProps) {
  const mutation = useGenerateMinutes();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { isError, isPending } = mutation;

  useEffect(() => {
    if (isError) {
      buttonRef.current?.focus();
    }
  }, [isError]);

  return (
    <div className="space-y-3">
      <Button
        ref={buttonRef}
        type="button"
        disabled={isPending}
        aria-busy={isPending}
        onClick={() => mutation.mutate(sessionId)}
      >
        <FilePlus2 className="size-4" aria-hidden="true" />
        <span>{isPending ? 'Generando acta…' : 'Generar acta'}</span>
      </Button>
      {isError && (
        <Alert variant="danger">
          <AlertDescription>{getMinutesErrorMessage(mutation.error)}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
