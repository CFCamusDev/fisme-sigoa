import type { AuditVerificationDto } from '@sigoa/shared';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { formatDateTime } from '@/lib/date';
import { AUDIT_FAILURE_REASON_LABELS } from '../types/audit-action-labels';

const NUMBER_FORMAT = new Intl.NumberFormat('es-PE');

export interface IntegrityResultProps {
  readonly result: AuditVerificationDto;
  readonly onViewRecord: (sequence: string) => void;
}

/** Resultado de la verificación: «Cadena íntegra» o el primer registro alterado (CA2, CA3). */
export function IntegrityResult({ result, onViewRecord }: IntegrityResultProps) {
  const checkedText = `${NUMBER_FORMAT.format(result.checked)} registro(s) recorrido(s)`;

  return (
    <div className="space-y-3 rounded-md border border-border bg-card p-4 text-card-foreground">
      {result.firstInvalid === null ? (
        <>
          <StatusBadge status="MET" label="Cadena íntegra" />
          <p className="text-sm text-foreground">
            {`Ningún registro fue alterado. ${checkedText}.`}
          </p>
        </>
      ) : (
        <>
          <StatusBadge status="NOT_MET" label="Cadena alterada" />
          <p className="text-sm text-foreground">
            {`Primer registro alterado: N.º ${result.firstInvalid.sequence}. `}
            {AUDIT_FAILURE_REASON_LABELS[result.firstInvalid.reason]}.
          </p>
          <p className="text-sm text-muted-foreground">{`${checkedText} antes del fallo.`}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onViewRecord(result.firstInvalid!.sequence)}
          >
            {`Ver el registro ${result.firstInvalid.sequence}`}
          </Button>
        </>
      )}
      <p className="text-small text-muted-foreground">
        {`Verificado el ${formatDateTime(result.verifiedAt)}.`}
      </p>
    </div>
  );
}
