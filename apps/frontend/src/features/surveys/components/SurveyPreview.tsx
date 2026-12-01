import type { ResponseScaleDto, SurveyDto, SurveyQuestionDto } from '@sigoa/shared';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

export interface SurveyPreviewProps {
  readonly survey: SurveyDto;
  readonly scales?: readonly ResponseScaleDto[];
}

function isClosedScaleQuestion(question: SurveyQuestionDto): boolean {
  return question.type === 'OE' || question.type === 'AG';
}

export function SurveyPreview({ survey, scales = [] }: SurveyPreviewProps) {
  const orderedSections = [...survey.sections].sort((a, b) => a.order - b.order);
  const scalesById = new Map(scales.map((scale) => [scale.id, scale]));

  return (
    <div className="space-y-6 rounded-lg border border-border bg-card p-6 text-card-foreground">
      <div className="space-y-1 border-b border-border pb-4">
        <h3 className="text-lg font-semibold text-foreground">{survey.title}</h3>
        <p className="text-sm text-muted-foreground">
          Vista previa de solo lectura, tal como la verá el constituyente.
        </p>
      </div>

      <div className="space-y-5">
        {orderedSections.map((section) => {
          const orderedQuestions = [...section.questions].sort((a, b) => a.order - b.order);

          return (
            <fieldset
              key={section.id}
              className="space-y-4 rounded-md border border-border bg-background p-4"
            >
              <legend className="px-1 text-base font-semibold text-foreground">
                {section.title}
              </legend>
              {section.description && (
                <p className="text-sm text-muted-foreground">{section.description}</p>
              )}

              <ol className="space-y-4">
                {orderedQuestions.map((question, index) => {
                  const scale = question.scaleId ? scalesById.get(question.scaleId) : undefined;
                  const orderedLevels = scale
                    ? [...scale.levels].sort((a, b) => a.order - b.order)
                    : [];

                  return (
                    <li key={question.id} className="space-y-2">
                      <p className="text-sm font-medium text-foreground">
                        <span>
                          {index + 1}. {question.text}
                        </span>{' '}
                        {question.required && (
                          <span className="text-xs font-normal text-muted-foreground">
                            (obligatoria)
                          </span>
                        )}
                      </p>

                      {question.type === 'OPEN' ? (
                        <Textarea
                          disabled
                          rows={3}
                          placeholder="Respuesta abierta"
                          aria-label={question.text}
                        />
                      ) : question.type === 'DECLARATION' ? (
                        <div className="flex items-center gap-2">
                          <Checkbox disabled aria-label={question.text} />
                          <span className="text-sm text-muted-foreground">
                            Acepto la declaración
                          </span>
                        </div>
                      ) : isClosedScaleQuestion(question) ? (
                        question.scaleId === null ? (
                          <p className="text-sm font-medium text-warning">Falta escala</p>
                        ) : orderedLevels.length > 0 ? (
                          <div
                            role="radiogroup"
                            aria-label={question.text}
                            className="flex flex-wrap gap-4"
                          >
                            {orderedLevels.map((level) => (
                              <label
                                key={`${question.id}-${level.order}`}
                                className="flex items-center gap-2 text-sm text-muted-foreground"
                              >
                                <input
                                  type="radio"
                                  disabled
                                  name={`preview-${question.id}`}
                                  value={String(level.value)}
                                  className="size-4 accent-primary"
                                />
                                <span>{level.label}</span>
                              </label>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            {question.scaleName ?? 'Escala asignada'}
                          </p>
                        )
                      ) : (
                        <Input
                          type="text"
                          disabled
                          placeholder="Respuesta corta"
                          aria-label={question.text}
                        />
                      )}
                    </li>
                  );
                })}
              </ol>
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
