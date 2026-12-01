import { useEffect, useId } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  SURVEY_QUESTION_TEXT_MAX_LENGTH,
  type ResponseScaleDto,
  type SurveyQuestionDto,
  type UpdateSurveyQuestionRequest,
} from '@sigoa/shared';
import { AlertTriangle } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { FormDialog } from '@/components/common';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useResponseScales } from '@/features/parameters';
import { useUpdateSurveyQuestion } from '../hooks/use-update-survey-question';
import { getSurveyErrorMessage } from '../lib/survey-error-message';

const questionEditorFormSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'El texto de la pregunta es obligatorio')
    .max(
      SURVEY_QUESTION_TEXT_MAX_LENGTH,
      `El texto de la pregunta no puede superar ${SURVEY_QUESTION_TEXT_MAX_LENGTH} caracteres`,
    ),
  scaleId: z.string(),
  required: z.boolean(),
});

type QuestionEditorFormValues = z.infer<typeof questionEditorFormSchema>;

const LOCKED_REQUIRED_TYPES: ReadonlySet<SurveyQuestionDto['type']> = new Set([
  'RESPONDENT_NAME',
  'RESPONDENT_DNI',
  'RESPONDENT_POSITION',
  'DECLARATION',
]);

const SCALE_SUPPORTED_TYPES: ReadonlySet<SurveyQuestionDto['type']> = new Set(['OE', 'AG']);

export interface SurveyQuestionEditorProps {
  readonly sessionId: string;
  readonly question: SurveyQuestionDto | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly scales?: readonly ResponseScaleDto[];
}

export function SurveyQuestionEditor({
  sessionId,
  question,
  open,
  onOpenChange,
  scales: scalesProp,
}: SurveyQuestionEditorProps) {
  const textId = useId();
  const textErrorId = useId();
  const scaleId = useId();
  const requiredId = useId();

  const scalesQuery = useResponseScales(undefined, {
    enabled: open && scalesProp === undefined,
  });
  const scales = scalesProp ?? scalesQuery.data?.items ?? [];

  const updateMutation = useUpdateSurveyQuestion(sessionId);

  const form = useForm<QuestionEditorFormValues>({
    resolver: zodResolver(questionEditorFormSchema),
    defaultValues: {
      text: question?.text ?? '',
      scaleId: question?.scaleId ?? '',
      required: question?.required ?? true,
    },
  });

  const resetForm = form.reset;
  const resetMutation = updateMutation.reset;
  const requiredValue = useWatch({ control: form.control, name: 'required' });

  useEffect(() => {
    if (open && question) {
      resetForm({
        text: question.text,
        scaleId: question.scaleId ?? '',
        required: LOCKED_REQUIRED_TYPES.has(question.type) ? true : question.required,
      });
      resetMutation();
    }
  }, [open, question, resetForm, resetMutation]);

  if (!question) {
    return null;
  }

  const supportsScale = SCALE_SUPPORTED_TYPES.has(question.type);
  const isRequiredLocked = LOCKED_REQUIRED_TYPES.has(question.type);
  const textError = form.formState.errors.text?.message;

  const handleSubmit = form.handleSubmit(async (values) => {
    const trimmedText = values.text.trim();
    const nextScaleId = values.scaleId === '' ? null : values.scaleId;
    const payload: UpdateSurveyQuestionRequest = {};

    if (trimmedText !== question.text) {
      payload.text = trimmedText;
    }
    if (supportsScale && nextScaleId !== question.scaleId) {
      payload.scaleId = nextScaleId;
    }
    if (!isRequiredLocked && values.required !== question.required) {
      payload.required = values.required;
    }

    if (Object.keys(payload).length === 0) {
      onOpenChange(false);
      return;
    }

    try {
      await updateMutation.mutateAsync({
        questionId: question.id,
        data: payload,
      });
      onOpenChange(false);
    } catch {
      // El estado de error de la mutación se muestra en la alerta del diálogo.
    }
  });

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!updateMutation.isPending) {
          onOpenChange(nextOpen);
        }
      }}
      title="Editar pregunta"
      description="Ajusta la redacción, la escala o si la respuesta es obligatoria."
    >
      <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
        {updateMutation.isError && (
          <Alert variant="danger">
            <AlertTriangle className="size-4" />
            <AlertDescription>{getSurveyErrorMessage(updateMutation.error)}</AlertDescription>
          </Alert>
        )}

        {question.officialStatement !== null && (
          <div className="space-y-1 rounded-md border border-border bg-muted/40 p-3 text-sm">
            <p className="font-medium text-foreground">
              Enunciado oficial del catálogo
              {question.catalogItemCode ? ` (${question.catalogItemCode})` : ''}
            </p>
            <p className="text-muted-foreground">{question.officialStatement}</p>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor={textId}>Texto de la pregunta</Label>
          <Textarea
            id={textId}
            rows={4}
            maxLength={SURVEY_QUESTION_TEXT_MAX_LENGTH + 50}
            aria-invalid={Boolean(textError)}
            aria-describedby={textError ? textErrorId : undefined}
            disabled={updateMutation.isPending}
            {...form.register('text')}
          />
          {textError && (
            <p id={textErrorId} className="text-xs text-danger">
              {textError}
            </p>
          )}
        </div>

        {supportsScale && (
          <div className="space-y-1.5">
            <Label htmlFor={scaleId}>Escala de respuesta</Label>
            <Select
              id={scaleId}
              disabled={
                updateMutation.isPending || (scalesProp === undefined && scalesQuery.isLoading)
              }
              {...form.register('scaleId')}
            >
              <option value="">Sin escala</option>
              {scales.map((scale) => (
                <option key={scale.id} value={scale.id}>
                  {scale.name}
                </option>
              ))}
            </Select>
          </div>
        )}

        <div className="flex items-center gap-2">
          <Checkbox
            id={requiredId}
            checked={isRequiredLocked ? true : requiredValue}
            disabled={isRequiredLocked || updateMutation.isPending}
            onChange={(event) => {
              if (!isRequiredLocked) {
                form.setValue('required', event.target.checked, { shouldDirty: true });
              }
            }}
          />
          <Label htmlFor={requiredId} className="cursor-pointer font-normal">
            Respuesta obligatoria
          </Label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={updateMutation.isPending}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={updateMutation.isPending}>
            {updateMutation.isPending ? 'Guardando…' : 'Guardar'}
          </Button>
        </div>
      </form>
    </FormDialog>
  );
}
