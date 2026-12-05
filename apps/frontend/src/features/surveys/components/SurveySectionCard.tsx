import type { SurveyQuestionDto, SurveySectionDto } from '@sigoa/shared';
import { ArrowDown, ArrowUp, Pencil, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  SURVEY_PROCESS_TYPE_LABELS,
  SURVEY_QUESTION_TYPE_LABELS,
  SURVEY_SECTION_KIND_LABELS,
} from '../lib/survey-labels';

export interface SurveySectionCardProps {
  readonly section: SurveySectionDto;
  readonly canEdit: boolean;
  readonly isDraft: boolean;
  readonly isReordering: boolean;
  readonly canMoveSectionUp: boolean;
  readonly canMoveSectionDown: boolean;
  readonly onMoveSection: (sectionId: string, direction: 'up' | 'down') => void;
  readonly onMoveQuestion: (
    sectionId: string,
    questionId: string,
    direction: 'up' | 'down',
  ) => void;
  readonly onEditQuestion: (question: SurveyQuestionDto) => void;
}

export function SurveySectionCard({
  section,
  canEdit,
  isDraft,
  isReordering,
  canMoveSectionUp,
  canMoveSectionDown,
  onMoveSection,
  onMoveQuestion,
  onEditQuestion,
}: SurveySectionCardProps) {
  const orderedQuestions = [...section.questions].sort((a, b) => a.order - b.order);
  const processLabel = section.processType ? SURVEY_PROCESS_TYPE_LABELS[section.processType] : null;
  const showActions = canEdit && isDraft;

  return (
    <section
      aria-labelledby={`section-heading-${section.id}`}
      className="bg-card text-card-foreground border-border space-y-4 rounded-lg border p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <h3
            id={`section-heading-${section.id}`}
            className="text-foreground text-base font-semibold"
          >
            {section.title}
          </h3>
          <p className="text-muted-foreground text-xs">
            {SURVEY_SECTION_KIND_LABELS[section.kind]}
            {processLabel ? ` · ${processLabel}` : ''}
          </p>
        </div>

        {showActions && section.kind === 'PROCESS' && (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Subir sección ${section.title}`}
              disabled={!canMoveSectionUp || isReordering}
              onClick={() => onMoveSection(section.id, 'up')}
            >
              <ArrowUp className="size-4" aria-hidden="true" />
              <span>Subir</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Bajar sección ${section.title}`}
              disabled={!canMoveSectionDown || isReordering}
              onClick={() => onMoveSection(section.id, 'down')}
            >
              <ArrowDown className="size-4" aria-hidden="true" />
              <span>Bajar</span>
            </Button>
          </div>
        )}
      </div>

      <ol className="space-y-3">
        {orderedQuestions.map((question, index) => {
          const isClosedCatalog = question.type === 'OE' || question.type === 'AG';
          const missingScale = isClosedCatalog && !question.scaleId;

          return (
            <li
              key={question.id}
              className="border-border bg-background space-y-2 rounded-md border p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-muted-foreground font-medium">
                      {SURVEY_QUESTION_TYPE_LABELS[question.type]}
                    </span>
                    {question.catalogItemCode && (
                      <span className="bg-muted text-foreground rounded px-1.5 py-0.5 font-mono">
                        {question.catalogItemCode}
                      </span>
                    )}
                    <span className="text-muted-foreground">
                      · {question.required ? 'Obligatoria' : 'Opcional'}
                    </span>
                  </div>
                  <p className="text-foreground text-sm font-medium">{question.text}</p>
                </div>

                {showActions && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Editar pregunta: ${question.text}`}
                      disabled={isReordering}
                      onClick={() => onEditQuestion(question)}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      <span>Editar</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Subir pregunta: ${question.text}`}
                      disabled={index === 0 || isReordering}
                      onClick={() => onMoveQuestion(section.id, question.id, 'up')}
                    >
                      <ArrowUp className="size-3.5" aria-hidden="true" />
                      <span>Subir</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Bajar pregunta: ${question.text}`}
                      disabled={index === orderedQuestions.length - 1 || isReordering}
                      onClick={() => onMoveQuestion(section.id, question.id, 'down')}
                    >
                      <ArrowDown className="size-3.5" aria-hidden="true" />
                      <span>Bajar</span>
                    </Button>
                  </div>
                )}
              </div>

              {isClosedCatalog && question.officialStatement && (
                <div className="text-muted-foreground text-xs">
                  <span className="font-semibold">Enunciado oficial (no editable): </span>
                  <span>{question.officialStatement}</span>
                </div>
              )}

              {isClosedCatalog && (
                <div className="text-xs">
                  {missingScale ? (
                    <p className="text-warning inline-flex items-center gap-1.5 font-medium">
                      <TriangleAlert className="size-3.5" aria-hidden="true" />
                      <span>Falta escala: no se podrá publicar</span>
                    </p>
                  ) : (
                    <p className="text-muted-foreground">
                      <span className="font-medium">Escala: </span>
                      <span>{question.scaleName}</span>
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
