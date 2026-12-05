import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import type {
  PublicSurveyDto,
  SubmitInvitationResponseRequest,
  SubmitSessionResponseRequest,
} from '@sigoa/shared';
import { Controller, useForm } from 'react-hook-form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  buildPublicResponseDefaultValues,
  buildPublicResponseFormSchema,
  toSubmitRequest,
  type PublicSurveyFormValues,
} from '../lib/public-survey-form';

export interface PublicSurveyFormProps {
  readonly survey: PublicSurveyDto;
  readonly isSubmitting: boolean;
  readonly serverErrorMessage: string | null;
  readonly onSubmit: (
    payload: SubmitInvitationResponseRequest | SubmitSessionResponseRequest,
  ) => Promise<void>;
}

const IDENTITY_QUESTION_TYPES = new Set([
  'RESPONDENT_NAME',
  'RESPONDENT_DNI',
  'RESPONDENT_POSITION',
]);

export function PublicSurveyForm({
  survey,
  isSubmitting,
  serverErrorMessage,
  onSubmit,
}: PublicSurveyFormProps) {
  const schema = useMemo(() => buildPublicResponseFormSchema(survey), [survey]);
  const defaultValues = useMemo(() => buildPublicResponseDefaultValues(survey), [survey]);

  const {
    control,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues,
    shouldFocusError: true,
  });

  const declarationQuestion = survey.sections
    .flatMap((section) => section.questions)
    .find((question) => question.type === 'DECLARATION');

  const handleValidSubmit = async (values: PublicSurveyFormValues) => {
    const payload = toSubmitRequest(survey, values);
    await onSubmit(payload);
  };

  return (
    <form onSubmit={handleSubmit(handleValidSubmit)} noValidate className="space-y-6">
      {serverErrorMessage ? (
        <Alert variant="danger">
          <AlertDescription>{serverErrorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {survey.access.requiresRespondentData ? (
        <fieldset className="space-y-4 rounded-lg border border-border bg-card p-5 text-card-foreground">
          <legend className="px-1 text-h3 font-semibold text-foreground">
            Datos del participante
          </legend>

          <div className="space-y-1.5">
            <Label htmlFor="respondent-fullName">
              Nombres y apellidos <span className="text-muted-foreground">(obligatoria)</span>
            </Label>
            <Input
              id="respondent-fullName"
              type="text"
              autoComplete="name"
              className="w-full"
              aria-invalid={Boolean(errors.respondent?.fullName)}
              aria-describedby={
                errors.respondent?.fullName ? 'respondent-fullName-error' : undefined
              }
              {...register('respondent.fullName')}
            />
            {errors.respondent?.fullName ? (
              <p id="respondent-fullName-error" role="alert" className="text-meta text-destructive">
                {errors.respondent.fullName.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="respondent-dni">
              DNI <span className="text-muted-foreground">(obligatoria)</span>
            </Label>
            <Input
              id="respondent-dni"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              className="w-full"
              aria-invalid={Boolean(errors.respondent?.dni)}
              aria-describedby={
                [
                  survey.access.representsInstitution ? 'respondent-dni-help' : null,
                  errors.respondent?.dni ? 'respondent-dni-error' : null,
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              {...register('respondent.dni')}
            />
            {survey.access.representsInstitution ? (
              <p id="respondent-dni-help" className="text-meta text-muted-foreground">
                Ingresa el DNI de tu representante legal registrado
              </p>
            ) : null}
            {errors.respondent?.dni ? (
              <p id="respondent-dni-error" role="alert" className="text-meta text-destructive">
                {errors.respondent.dni.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="respondent-position">
              Cargo o condición <span className="text-muted-foreground">(obligatoria)</span>
            </Label>
            <Input
              id="respondent-position"
              type="text"
              autoComplete="organization-title"
              className="w-full"
              aria-invalid={Boolean(errors.respondent?.position)}
              aria-describedby={
                errors.respondent?.position ? 'respondent-position-error' : undefined
              }
              {...register('respondent.position')}
            />
            {errors.respondent?.position ? (
              <p id="respondent-position-error" role="alert" className="text-meta text-destructive">
                {errors.respondent.position.message}
              </p>
            ) : null}
          </div>
        </fieldset>
      ) : null}

      {survey.sections.map((section) => {
        const answerableQuestions = section.questions.filter(
          (q) => !IDENTITY_QUESTION_TYPES.has(q.type) && q.type !== 'DECLARATION',
        );
        if (answerableQuestions.length === 0) {
          return null;
        }

        return (
          <fieldset
            key={section.id}
            className="space-y-5 rounded-lg border border-border bg-card p-5 text-card-foreground"
          >
            <legend className="px-1 text-h3 font-semibold text-foreground break-words">
              {section.title}
            </legend>

            {answerableQuestions.map((question) => {
              const error = errors.answers?.[question.id];
              const errorId = `error-${question.id}`;

              if (question.type === 'OPEN') {
                const inputId = `question-${question.id}`;
                return (
                  <div key={question.id} className="space-y-2">
                    <Label htmlFor={inputId} className="block leading-snug break-words">
                      {question.text}{' '}
                      {question.required ? (
                        <span className="text-muted-foreground">(obligatoria)</span>
                      ) : null}
                    </Label>
                    <Textarea
                      id={inputId}
                      rows={4}
                      className="w-full"
                      aria-invalid={Boolean(error)}
                      aria-describedby={error ? errorId : undefined}
                      {...register(`answers.${question.id}`)}
                    />
                    {error ? (
                      <p id={errorId} role="alert" className="text-meta text-destructive">
                        {error.message}
                      </p>
                    ) : null}
                  </div>
                );
              }

              const labelId = `question-label-${question.id}`;
              return (
                <div key={question.id} className="space-y-2.5">
                  <p id={labelId} className="text-body font-medium text-foreground break-words">
                    {question.text}{' '}
                    {question.required ? (
                      <span className="text-muted-foreground">(obligatoria)</span>
                    ) : null}
                  </p>

                  <Controller
                    control={control}
                    name={`answers.${question.id}`}
                    render={({ field }) => (
                      <div
                        role="radiogroup"
                        aria-labelledby={labelId}
                        aria-invalid={Boolean(error)}
                        aria-describedby={error ? errorId : undefined}
                        className="flex flex-col gap-2"
                      >
                        {(question.scale?.levels ?? []).map((level) => {
                          const optionId = `q-${question.id}-lvl-${level.id}`;
                          const checked = field.value === level.id;
                          return (
                            <label
                              key={level.id}
                              htmlFor={optionId}
                              className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md border border-border bg-background px-3 py-2 text-body text-foreground transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted"
                            >
                              <input
                                id={optionId}
                                type="radio"
                                name={field.name}
                                value={level.id}
                                checked={checked}
                                onChange={() => field.onChange(level.id)}
                                onBlur={field.onBlur}
                                ref={field.ref}
                                className="size-4 shrink-0 accent-primary"
                              />
                              <span className="min-w-0 break-words">
                                {level.label}{' '}
                                <span className="text-meta text-muted-foreground">
                                  ({level.value})
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  />

                  {error ? (
                    <p id={errorId} role="alert" className="text-meta text-destructive">
                      {error.message}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </fieldset>
        );
      })}

      <fieldset className="space-y-2 rounded-lg border border-border bg-card p-5 text-card-foreground">
        <legend className="px-1 text-h3 font-semibold text-foreground">Confirmación</legend>
        <div className="flex min-h-11 items-start gap-3">
          <Checkbox
            id="declaration-accepted"
            aria-invalid={Boolean(errors.declarationAccepted)}
            aria-describedby={errors.declarationAccepted ? 'declaration-accepted-error' : undefined}
            className="mt-1"
            {...register('declarationAccepted')}
          />
          <Label htmlFor="declaration-accepted" className="cursor-pointer leading-snug break-words">
            {declarationQuestion?.text ??
              'Declaro que la información proporcionada refleja mi apreciación personal y autorizo su uso para fines de mejora académica.'}{' '}
            <span className="text-muted-foreground">(obligatoria)</span>
          </Label>
        </div>
        {errors.declarationAccepted ? (
          <p id="declaration-accepted-error" role="alert" className="text-meta text-destructive">
            {errors.declarationAccepted.message}
          </p>
        ) : null}
      </fieldset>

      <Button
        type="submit"
        disabled={isSubmitting}
        aria-disabled={isSubmitting}
        className="min-h-11 w-full"
      >
        {isSubmitting ? 'Enviando…' : 'Enviar respuesta'}
      </Button>
    </form>
  );
}
