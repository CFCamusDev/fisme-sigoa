import type { ValidationDetail } from '@sigoa/shared';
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

export interface PlanAssessmentApproveDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly isApproving: boolean;
  readonly errorMessage: string | null;
  readonly errorDetails: readonly ValidationDetail[];
  readonly onConfirm: () => Promise<void>;
}

export function PlanAssessmentApproveDialog({
  open,
  onOpenChange,
  isApproving,
  errorMessage,
  errorDetails,
  onConfirm,
}: PlanAssessmentApproveDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Aprobar Plan Assessment</DialogTitle>
          <DialogDescription>
            Al aprobar, el plan queda bloqueado para el semestre y ya no podrá editarse.
          </DialogDescription>
        </DialogHeader>

        {errorMessage ? (
          <Alert variant="danger">
            <AlertDescription className="space-y-2">
              <p>{errorMessage}</p>
              {errorDetails.length > 0 ? (
                <ul className="list-disc space-y-1 pl-4 text-xs">
                  {errorDetails.map((detail) => (
                    <li key={`${detail.path}-${detail.message}`}>{detail.message}</li>
                  ))}
                </ul>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isApproving}
          >
            Cancelar
          </Button>
          <Button type="button" onClick={() => void onConfirm()} disabled={isApproving}>
            {isApproving ? 'Aprobando…' : 'Confirmar aprobación'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
