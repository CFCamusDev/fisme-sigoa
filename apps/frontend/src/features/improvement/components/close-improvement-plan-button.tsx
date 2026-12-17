import { useId, useState } from 'react';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-error';
import { useCloseImprovementPlan } from '../hooks/use-close-improvement-plan';

export interface CloseImprovementPlanButtonProps {
  readonly planId: string;
  readonly year: number;
  readonly pendingEvaluationCount: number;
  readonly hasActions: boolean;
  readonly onClosed: () => void;
}

function getCloseErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status !== undefined && error.status < 500) {
    return error.message.trim() || 'No se pudo cerrar el plan de mejora.';
  }
  return 'No se pudo cerrar el plan de mejora. Inténtalo nuevamente.';
}

export function CloseImprovementPlanButton({
  planId,
  year,
  pendingEvaluationCount,
  hasActions,
  onClosed,
}: CloseImprovementPlanButtonProps) {
  const [open, setOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const closeMutation = useCloseImprovementPlan(planId);
  const hintId = useId();

  const blockedReason = !hasActions
    ? 'El plan no tiene acciones asociadas'
    : pendingEvaluationCount === 1
      ? 'Falta 1 acción por evaluar'
      : pendingEvaluationCount > 1
        ? `Faltan ${pendingEvaluationCount} acciones por evaluar`
        : null;

  const disabled = blockedReason !== null || closeMutation.isPending;

  async function handleConfirm() {
    setErrorMessage(null);
    try {
      await closeMutation.mutateAsync();
      setOpen(false);
      onClosed();
    } catch (error) {
      setErrorMessage(getCloseErrorMessage(error));
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        disabled={disabled}
        aria-describedby={blockedReason ? hintId : undefined}
        onClick={() => {
          setErrorMessage(null);
          setOpen(true);
        }}
      >
        Cerrar plan
      </Button>
      {blockedReason && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {blockedReason}
        </p>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Cerrar el plan de mejora ${year}`}
        description="Pasará a Cerrado y dejará de editarse. Esta acción no se puede deshacer."
        confirmLabel="Confirmar"
        pendingLabel="Cerrando…"
        isPending={closeMutation.isPending}
        error={errorMessage}
        onConfirm={() => handleConfirm()}
      />
    </div>
  );
}
