import { useState } from 'react';
import type { SurveyDto, SurveyQuestionDto } from '@sigoa/shared';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Plus, TriangleAlert } from 'lucide-react';
import { Can } from '@/components/common/can';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useResponseScales } from '@/features/parameters';
import { usePermission } from '@/hooks/use-permission';
import { useReorderSurvey } from '../hooks/use-reorder-survey';
import { useSessionSurveys } from '../hooks/use-session-surveys';
import { getSurveyErrorMessage } from '../lib/survey-error-message';
import { buildReorderRequest } from '../lib/survey-order';
import { findQuestionsWithoutScale } from '../lib/survey-readiness';
import { CreateSurveyDialog } from './CreateSurveyDialog';
import { CloseSurveyDialog } from './CloseSurveyDialog';
import { InvitationsPanel } from './InvitationsPanel';
import { ParticipationPanel } from './ParticipationPanel';
import { PublishSurveyDialog } from './PublishSurveyDialog';
import { SessionLinkDialog } from './SessionLinkDialog';
import { SurveyResultsPanel } from './SurveyResultsPanel';
import { SurveyPreview } from './SurveyPreview';
import { SurveyQuestionEditor } from './SurveyQuestionEditor';
import { SurveySectionCard } from './SurveySectionCard';

function formatSurveyDate(isoString: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(isoString));
}

interface SurveyBuilderPageProps {
  readonly sessionId: string;
}

export function SurveyBuilderPage({ sessionId }: SurveyBuilderPageProps) {
  const { data, isLoading, isError, error, refetch } = useSessionSurveys(sessionId);
  const reorderMutation = useReorderSurvey(sessionId);
  const { allowed: canEdit } = usePermission('encuesta.editar', 'GLOBAL');

  const [createOpen, setCreateOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<SurveyQuestionDto | null>(null);
  const [publishingSurvey, setPublishingSurvey] = useState<SurveyDto | null>(null);
  const [closingSurvey, setClosingSurvey] = useState<SurveyDto | null>(null);
  const [linkSurveyId, setLinkSurveyId] = useState<string | null>(null);

  const surveys = data?.items ?? [];
  const scalesQuery = useResponseScales(undefined, { enabled: surveys.length > 0 });

  const handleMoveSection = (survey: SurveyDto, sectionId: string, direction: 'up' | 'down') => {
    const request = buildReorderRequest(survey, { kind: 'section', sectionId, direction });
    if (!request) {
      return;
    }
    reorderMutation.mutate({ surveyId: survey.id, data: request });
  };

  const handleMoveQuestion = (
    survey: SurveyDto,
    sectionId: string,
    questionId: string,
    direction: 'up' | 'down',
  ) => {
    const request = buildReorderRequest(survey, {
      kind: 'question',
      sectionId,
      questionId,
      direction,
    });
    if (!request) {
      return;
    }
    reorderMutation.mutate({ surveyId: survey.id, data: request });
  };

  return (
    <section
      aria-labelledby="survey-builder-heading"
      className="bg-background text-foreground space-y-6 p-6"
      data-session-id={sessionId}
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/sesiones"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Volver a sesiones</span>
          </Link>
          <h1 id="survey-builder-heading" className="text-2xl font-semibold tracking-tight">
            Encuestas de la sesión
          </h1>
          <p className="text-muted-foreground text-sm">
            Administra las encuestas generadas para esta sesión con constituyentes.
          </p>
        </div>

        <Can permission="encuesta.editar" scope="GLOBAL">
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" aria-hidden="true" />
            <span>Crear encuesta</span>
          </Button>
        </Can>
      </header>

      {reorderMutation.error && (
        <Alert variant="danger">
          <AlertDescription>{getSurveyErrorMessage(reorderMutation.error)}</AlertDescription>
        </Alert>
      )}

      {isLoading ? (
        <LoadingState message="Cargando encuestas de la sesión…" />
      ) : isError ? (
        <ErrorState
          title="No se pudieron cargar las encuestas"
          message={getSurveyErrorMessage(error)}
          onRetry={() => void refetch()}
        />
      ) : surveys.length === 0 ? (
        <EmptyState
          title="Aún no hay encuestas registradas"
          description="Crea una encuesta desde la plantilla de los procesos vinculados a esta sesión."
          action={
            <Can permission="encuesta.editar" scope="GLOBAL">
              <Button type="button" onClick={() => setCreateOpen(true)}>
                <Plus className="size-4" aria-hidden="true" />
                <span>Crear encuesta</span>
              </Button>
            </Can>
          }
        />
      ) : (
        <div className="space-y-8">
          {surveys.map((survey) => {
            const orderedSections = [...survey.sections].sort((a, b) => a.order - b.order);
            const processSections = orderedSections.filter((section) => section.kind === 'PROCESS');
            const firstProcessId = processSections[0]?.id;
            const lastProcessId = processSections[processSections.length - 1]?.id;
            const isDraft = survey.status === 'DRAFT';
            const missingScaleQuestions = findQuestionsWithoutScale(survey);

            return (
              <article
                key={survey.id}
                className="bg-card text-card-foreground border-border space-y-4 rounded-xl border p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-foreground text-lg font-semibold">{survey.title}</h2>
                    <StatusBadge status={survey.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-muted-foreground text-sm">
                      Participación mínima:{' '}
                      <span className="text-foreground font-medium">
                        {new Intl.NumberFormat('es-PE').format(survey.minParticipation)}
                      </span>
                    </p>
                    {isDraft && (
                      <Can permission="encuesta.publicar" scope="GLOBAL">
                        <Button
                          type="button"
                          size="sm"
                          disabled={missingScaleQuestions.length > 0}
                          onClick={() => setPublishingSurvey(survey)}
                        >
                          Publicar
                        </Button>
                      </Can>
                    )}
                    {survey.status === 'PUBLISHED' && (
                      <Can permission="encuesta.publicar" scope="GLOBAL">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setLinkSurveyId(survey.id)}
                        >
                          Enlace de sesión
                        </Button>
                      </Can>
                    )}
                    {survey.status === 'PUBLISHED' && (
                      <Can permission="encuesta.cerrar" scope="GLOBAL">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setClosingSurvey(survey)}
                        >
                          Cerrar encuesta
                        </Button>
                      </Can>
                    )}
                  </div>
                </div>

                {!isDraft && (
                  <Alert>
                    <AlertDescription>
                      <span>Esta encuesta ya no admite cambios.</span>
                      {survey.publishedAt && (
                        <span className="ml-2">
                          Publicada el {formatSurveyDate(survey.publishedAt)}.
                        </span>
                      )}
                      {survey.status === 'CLOSED' && survey.closedAt && (
                        <span className="ml-2">
                          Cerrada el {formatSurveyDate(survey.closedAt)}.
                          {survey.closeReason ? ` Motivo: ${survey.closeReason}` : ''}
                        </span>
                      )}
                    </AlertDescription>
                  </Alert>
                )}

                {missingScaleQuestions.length > 0 && (
                  <Alert variant="warning">
                    <TriangleAlert className="size-4" aria-hidden="true" />
                    <AlertTitle>
                      {missingScaleQuestions.length}{' '}
                      {missingScaleQuestions.length === 1
                        ? 'pregunta sin escala'
                        : 'preguntas sin escala'}
                    </AlertTitle>
                    <AlertDescription>
                      Asigna una escala a todas las preguntas cerradas antes de publicar.
                    </AlertDescription>
                  </Alert>
                )}

                <Tabs defaultValue="structure">
                  <TabsList>
                    <TabsTrigger value="structure">Estructura</TabsTrigger>
                    <TabsTrigger value="preview">Vista previa</TabsTrigger>
                    {!isDraft && <TabsTrigger value="participation">Participación</TabsTrigger>}
                    {!isDraft && <TabsTrigger value="invitations">Invitaciones</TabsTrigger>}
                    {!isDraft && <TabsTrigger value="results">Resultados</TabsTrigger>}
                  </TabsList>

                  <TabsContent value="structure" className="mt-4 space-y-4">
                    {orderedSections.map((section) => (
                      <SurveySectionCard
                        key={section.id}
                        section={section}
                        canEdit={canEdit}
                        isDraft={isDraft}
                        isReordering={reorderMutation.isPending}
                        canMoveSectionUp={
                          section.kind === 'PROCESS' && section.id !== firstProcessId
                        }
                        canMoveSectionDown={
                          section.kind === 'PROCESS' && section.id !== lastProcessId
                        }
                        onMoveSection={(sectionId, direction) =>
                          handleMoveSection(survey, sectionId, direction)
                        }
                        onMoveQuestion={(sectionId, questionId, direction) =>
                          handleMoveQuestion(survey, sectionId, questionId, direction)
                        }
                        onEditQuestion={(question) => setEditingQuestion(question)}
                      />
                    ))}
                  </TabsContent>

                  <TabsContent value="preview" className="mt-4">
                    <SurveyPreview survey={survey} scales={scalesQuery.data?.items} />
                  </TabsContent>

                  {!isDraft && (
                    <TabsContent value="participation" className="mt-4">
                      <ParticipationPanel
                        surveyId={survey.id}
                        status={survey.status}
                        closeReason={survey.closeReason}
                      />
                    </TabsContent>
                  )}

                  {!isDraft && (
                    <TabsContent value="invitations" className="mt-4">
                      <InvitationsPanel surveyId={survey.id} surveyStatus={survey.status} />
                    </TabsContent>
                  )}

                  {!isDraft && (
                    <TabsContent value="results" className="mt-4">
                      <SurveyResultsPanel surveyId={survey.id} />
                    </TabsContent>
                  )}
                </Tabs>
              </article>
            );
          })}
        </div>
      )}

      <CreateSurveyDialog sessionId={sessionId} open={createOpen} onOpenChange={setCreateOpen} />
      <PublishSurveyDialog
        sessionId={sessionId}
        survey={publishingSurvey}
        open={publishingSurvey !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setPublishingSurvey(null);
          }
        }}
      />
      <SessionLinkDialog
        sessionId={sessionId}
        survey={surveys.find((item) => item.id === linkSurveyId) ?? null}
        open={linkSurveyId !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setLinkSurveyId(null);
          }
        }}
      />
      <CloseSurveyDialog
        sessionId={sessionId}
        survey={closingSurvey}
        open={closingSurvey !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setClosingSurvey(null);
          }
        }}
      />
      <SurveyQuestionEditor
        sessionId={sessionId}
        question={editingQuestion}
        open={editingQuestion !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setEditingQuestion(null);
          }
        }}
        scales={scalesQuery.data?.items}
      />
    </section>
  );
}
