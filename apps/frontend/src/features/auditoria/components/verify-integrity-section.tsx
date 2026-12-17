import { useId } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-error';
import { useVerifyAudit } from '../hooks/use-verify-audit';
import { IntegrityResult } from './integrity-result';

export interface VerifyIntegritySectionProps {
  readonly onViewRecord: (sequence: string) => void;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return 'No se pudo verificar la integridad. Inténtalo de nuevo.';
}

/**
 * Verificación de integridad bajo demanda (HU-071, RS-042). El botón queda deshabilitado mientras
 * la verificación está en vuelo: un solo punto de entrada, sin doble clic (D5 del plan).
 */
export function VerifyIntegritySection({ onViewRecord }: VerifyIntegritySectionProps) {
  const headingId = useId();
  const mutation = useVerifyAudit();

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id={headingId} className="text-lg font-semibold text-foreground">
          Integridad de la bitácora
        </h2>
        <p className="text-sm text-muted-foreground">
          Recorre la cadena de hashes SHA-256 y comprueba que ningún registro fue modificado,
          eliminado o insertado fuera de la cadena.
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        disabled={mutation.isPending}
        onClick={() => {
          if (!mutation.isPending) {
            mutation.mutate();
          }
        }}
      >
        {mutation.isPending ? 'Verificando...' : 'Verificar integridad'}
      </Button>

      <div role="status" aria-live="polite">
        {mutation.isError && (
          <Alert variant="danger">
            <AlertDescription>{getErrorMessage(mutation.error)}</AlertDescription>
          </Alert>
        )}
        {mutation.isSuccess && !mutation.isPending && (
          <IntegrityResult result={mutation.data} onViewRecord={onViewRecord} />
        )}
      </div>
    </section>
  );
}
