import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  SURVEY_TITLE_MAX_LENGTH,
  createSurveyRequestSchema,
  type CreateSurveyRequest,
} from '@sigoa/shared';
import { useForm } from 'react-hook-form';
import { FormDialog } from '@/components/common/form-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCreateSurvey } from '../hooks/use-create-survey';
import { getSurveyErrorMessage } from '../lib/survey-error-message';

export interface CreateSurveyDialogProps {
  readonly sessionId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

export function CreateSurveyDialog({ sessionId, open, onOpenChange }: CreateSurveyDialogProps) {
  const createMutation = useCreateSurvey(sessionId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateSurveyRequest>({
    resolver: zodResolver(createSurveyRequestSchema),
    defaultValues: { title: '' },
  });

  useEffect(() => {
    if (open) {
      reset({ title: '' });
      createMutation.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reset]);

  const onSubmit = async (values: CreateSurveyRequest) => {
    try {
      await createMutation.mutateAsync({ title: values.title.trim() });
      onOpenChange(false);
    } catch {
      // El error se muestra en el diálogo mediante createMutation.error.
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Crear encuesta"
      description="Genera una encuesta con las secciones de los procesos vinculados a esta sesión."
      busy={createMutation.isPending}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {createMutation.error && (
          <Alert variant="danger">
            <AlertDescription>{getSurveyErrorMessage(createMutation.error)}</AlertDescription>
          </Alert>
        )}

        <div className="space-y-2">
          <Label htmlFor="survey-title">Título de la encuesta</Label>
          <Input
            id="survey-title"
            maxLength={SURVEY_TITLE_MAX_LENGTH}
            placeholder="Ej. Encuesta empleadores 2026"
            {...register('title')}
          />
          {errors.title && (
            <p role="alert" className="text-danger text-sm">
              {errors.title.message}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={createMutation.isPending}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Creando…' : 'Crear encuesta'}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}
