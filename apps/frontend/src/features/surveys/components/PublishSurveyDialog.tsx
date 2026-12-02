import { useEffect } from 'react';
import type { SurveyDto } from '@sigoa/shared';
import { FormDialog } from '@/components/common/form-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { usePublishSurvey } from '../hooks/use-publish-survey';
import { getSurveyErrorMessage } from '../lib/survey-error-message';

export interface PublishSurveyDialogProps {
  readonly sessionId: string;
  readonly survey: SurveyDto | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function PublishSurveyDialog({
  sessionId,
  survey,
  open,
  onOpenChange,
}: PublishSurveyDialogProps) {
  const publishMutation = usePublishSurvey(sessionId);

  useEffect(() => {
    if (open) {
      publishMutation.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, survey?.id]);

  const handleConfirm = async () => {
    if (!survey) {
      return;
    }
    try {
      await publishMutation.mutateAsync(survey.id);
      onOpenChange(false);
    } catch {
      // El error se muestra en el diálogo mediante publishMutation.error.
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Publicar encuesta"
      description="Al publicar, las preguntas quedan bloqueadas y la encuesta queda habilitada para enviar invitaciones y generar su enlace."
      busy={publishMutation.isPending}
    >
      <div className="space-y-4">
        {publishMutation.error && (
          <Alert variant="danger">
            <AlertDescription>{getSurveyErrorMessage(publishMutation.error)}</AlertDescription>
          </Alert>
        )}

        {survey && (
          <p className="text-foreground text-sm">
            ¿Deseas publicar la encuesta <span className="font-semibold">{survey.title}</span>?
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={publishMutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={publishMutation.isPending}
          >
            {publishMutation.isPending ? 'Publicando…' : 'Confirmar publicación'}
          </Button>
        </div>
      </div>
    </FormDialog>
  );
}
