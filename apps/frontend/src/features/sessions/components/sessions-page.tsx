import { useId, useMemo, useState } from 'react';
import type { SessionAttendeesResponse, SessionDto } from '@sigoa/shared';
import { useNavigate } from '@tanstack/react-router';
import { AlertTriangle, Plus } from 'lucide-react';
import { FormDialog, FormSheet, PageHeader } from '@/components/common';
import { Can } from '@/components/common/can';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useProcessExecutions } from '@/features/processes';
import { usePermission } from '@/hooks/use-permission';
import { useRestoreFocus } from '@/hooks/use-restore-focus';
import { useExecutionSessions } from '../hooks/use-execution-sessions';
import { getSessionErrorMessage } from '../lib/session-error-message';
import { formatSessionDate } from '../lib/session-labels';
import { SESSION_ROW_ACTIONS } from '../lib/session-row-actions';
import { SessionAttendeesPanel } from './session-attendees-panel';
import { SessionConvocationPanel } from './session-convocation-panel';
import { SessionEvidencesPanel } from './session-evidences-panel';
import { SessionForm } from './session-form';
import { SessionsTable } from './sessions-table';
import { FlowTourButton, TourPreviewSlot, tourAnchor } from '@/features/onboarding';

type PanelState =
  | { readonly mode: 'closed' }
  | { readonly mode: 'create' }
  | { readonly mode: 'edit'; readonly session: SessionDto }
  | { readonly mode: 'attendees'; readonly session: SessionDto }
  | { readonly mode: 'convocation'; readonly session: SessionDto }
  | { readonly mode: 'evidences'; readonly session: SessionDto };

const PAGE_SIZE = 20;

export function SessionsPage() {
  const navigate = useNavigate();
  const { allowed: canEditSession } = usePermission('sesion.editar', 'GLOBAL');
  const { allowed: canCreateExecution, isLoading: isExecPermLoading } = usePermission(
    'ejecucion.crear',
    'GLOBAL',
  );
  const executionSelectId = useId();
  const [selectedExecutionId, setSelectedExecutionId] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [panelState, setPanelState] = useState<PanelState>({ mode: 'closed' });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const { remember: rememberFocus, restore: restoreFocus } = useRestoreFocus();

  function captureActiveElement() {
    rememberFocus(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  }

  const executionsQuery = useProcessExecutions({ page: 1, pageSize: 100 });
  const executions = useMemo(
    () => executionsQuery.data?.items ?? [],
    [executionsQuery.data?.items],
  );

  const activeExecutionId = useMemo(() => {
    if (selectedExecutionId && executions.some((item) => item.id === selectedExecutionId)) {
      return selectedExecutionId;
    }
    return executions[0]?.id ?? '';
  }, [executions, selectedExecutionId]);

  const executionNamesById = useMemo(
    () => new Map(executions.map((item) => [item.id, item.name])),
    [executions],
  );

  const executionStatusesById = useMemo(
    () => new Map(executions.map((item) => [item.id, item.status])),
    [executions],
  );

  const sessionsQuery = useExecutionSessions(activeExecutionId || undefined, {
    page,
    pageSize: PAGE_SIZE,
  });

  const total = sessionsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function handleExecutionChange(nextId: string) {
    setSelectedExecutionId(nextId);
    setPage(1);
    setPanelState({ mode: 'closed' });
  }

  function handleSaved(saved: SessionDto) {
    const wasEditing = panelState.mode === 'edit';
    setPanelState({ mode: 'closed' });
    setStatusMessage(
      wasEditing
        ? 'Los cambios de la sesión se guardaron correctamente.'
        : 'La sesión se registró correctamente.',
    );
    if (saved.executionIds.length > 0 && !saved.executionIds.includes(activeExecutionId)) {
      setSelectedExecutionId(saved.executionIds[0] ?? '');
      setPage(1);
    }
  }

  function handleAttendeesSaved(response: SessionAttendeesResponse) {
    setPanelState({ mode: 'closed' });
    setStatusMessage(
      response.attendeeCount === 1
        ? 'Se registró 1 asistente en la sesión.'
        : `Se registraron ${response.attendeeCount} asistentes en la sesión.`,
    );
  }

  return (
    <div className="space-y-6 bg-background text-foreground">
      <PageHeader
        title="Sesiones"
        description="Registra y consulta reuniones con constituyentes vinculadas a las ejecuciones de proceso."
        actions={
          <>
            <FlowTourButton screen="/sesiones" />
            <span className="inline-flex" {...tourAnchor('sessions-actions')}>
              <Can permission="sesion.editar">
                <Button
                  type="button"
                  disabled={!activeExecutionId}
                  onClick={(event) => {
                    rememberFocus(event.currentTarget);
                    setStatusMessage(null);
                    setPanelState({ mode: 'create' });
                  }}
                >
                  <Plus className="mr-2 size-4" />
                  Nueva sesión
                </Button>
              </Can>
            </span>
          </>
        }
      />

      {statusMessage && (
        <div
          role="status"
          className="rounded-md border border-border bg-card px-4 py-3 text-sm text-card-foreground"
        >
          {statusMessage}
        </div>
      )}

      {executionsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          Cargando ejecuciones…
        </p>
      ) : executionsQuery.isError ? (
        <Alert variant="danger">
          <AlertTriangle className="size-4" />
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{getSessionErrorMessage(executionsQuery.error)}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void executionsQuery.refetch()}
            >
              Reintentar
            </Button>
          </AlertDescription>
        </Alert>
      ) : executions.length === 0 ? (
        <TourPreviewSlot id="row-actions-sessions" actions={SESSION_ROW_ACTIONS}>
          <div className="rounded-lg border border-border bg-card p-6 text-center text-card-foreground">
            <p className="text-sm text-muted-foreground">
              No existen ejecuciones de proceso registradas.
              {!isExecPermLoading && canCreateExecution ? (
                <>
                  {' '}
                  Crea una ejecución primero en{' '}
                  <a href="/ejecuciones" className="text-primary underline underline-offset-2">
                    Ejecuciones
                  </a>
                  .
                </>
              ) : null}
            </p>
          </div>
        </TourPreviewSlot>
      ) : (
        <>
          <div className="max-w-md space-y-1.5">
            <Label htmlFor={executionSelectId}>Ejecución</Label>
            <Select
              id={executionSelectId}
              value={activeExecutionId}
              onChange={(event) => handleExecutionChange(event.target.value)}
            >
              {executions.map((execution) => (
                <option key={execution.id} value={execution.id}>
                  {execution.name}
                </option>
              ))}
            </Select>
          </div>

          <FormDialog
            open={panelState.mode === 'create' || panelState.mode === 'edit'}
            onOpenChange={(open) => {
              if (!open) {
                setPanelState({ mode: 'closed' });
              }
            }}
            title={panelState.mode === 'edit' ? 'Editar sesión' : 'Registrar sesión'}
            description={
              panelState.mode === 'edit'
                ? 'Actualiza la fecha, modalidad, enlaces y ejecuciones vinculadas.'
                : 'Registra una nueva reunión con constituyentes vinculada a ejecuciones.'
            }
            size="md"
            onRestoreFocus={restoreFocus}
          >
            {panelState.mode === 'create' ? (
              <SessionForm
                key="create-session"
                inDialog
                onSaved={handleSaved}
                onCancel={() => setPanelState({ mode: 'closed' })}
              />
            ) : panelState.mode === 'edit' ? (
              <SessionForm
                key={`edit-${panelState.session.id}`}
                session={panelState.session}
                inDialog
                onSaved={handleSaved}
                onCancel={() => setPanelState({ mode: 'closed' })}
              />
            ) : null}
          </FormDialog>

          {sessionsQuery.isLoading ? (
            <p className="text-sm text-muted-foreground" aria-busy="true">
              Cargando sesiones…
            </p>
          ) : sessionsQuery.isError ? (
            <Alert variant="danger">
              <AlertTriangle className="size-4" />
              <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                <span>{getSessionErrorMessage(sessionsQuery.error)}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void sessionsQuery.refetch()}
                >
                  Reintentar
                </Button>
              </AlertDescription>
            </Alert>
          ) : (sessionsQuery.data?.items.length ?? 0) === 0 ? (
            <TourPreviewSlot id="row-actions-sessions" actions={SESSION_ROW_ACTIONS}>
              <div className="rounded-lg border border-border bg-card p-6 text-center text-card-foreground">
                <p className="text-sm text-muted-foreground">
                  Esta ejecución aún no tiene sesiones.
                </p>
              </div>
            </TourPreviewSlot>
          ) : (
            <div className="space-y-4" {...tourAnchor('sessions-list')}>
              <SessionsTable
                items={sessionsQuery.data?.items ?? []}
                executionNamesById={executionNamesById}
                executionStatusesById={executionStatusesById}
                onEdit={(session) => {
                  captureActiveElement();
                  setStatusMessage(null);
                  setPanelState({ mode: 'edit', session });
                }}
                onManageAttendees={(session) => {
                  captureActiveElement();
                  setStatusMessage(null);
                  setPanelState({ mode: 'attendees', session });
                }}
                onOpenConvocation={(session) => {
                  captureActiveElement();
                  setStatusMessage(null);
                  setPanelState({ mode: 'convocation', session });
                }}
                onOpenEvidences={(session) => {
                  captureActiveElement();
                  setStatusMessage(null);
                  setPanelState({ mode: 'evidences', session });
                }}
                onOpenSurveys={(session) => {
                  void navigate({
                    to: '/sesiones/$sessionId/encuestas',
                    params: { sessionId: session.id },
                  });
                }}
                onOpenMinutes={(session) => {
                  void navigate({
                    to: '/sesiones/$sessionId/acta',
                    params: { sessionId: session.id },
                  });
                }}
              />

              <FormSheet
                open={panelState.mode === 'attendees'}
                onOpenChange={(open) => {
                  if (!open) {
                    setPanelState({ mode: 'closed' });
                  }
                }}
                title={
                  panelState.mode === 'attendees'
                    ? `Asistentes de la sesión · ${formatSessionDate(panelState.session.sessionDate)} (${panelState.session.startTime})`
                    : 'Asistentes de la sesión'
                }
                description={
                  canEditSession
                    ? 'Marca quiénes asistieron de la lista del Anexo 3 y registra su cargo en la sesión.'
                    : 'Consulta quiénes asistieron de la lista del Anexo 3 y su cargo en la sesión.'
                }
                size="md"
                onRestoreFocus={restoreFocus}
              >
                {panelState.mode === 'attendees' ? (
                  <SessionAttendeesPanel
                    key={panelState.session.id}
                    session={panelState.session}
                    inPanel
                    onSaved={handleAttendeesSaved}
                    onCancel={() => setPanelState({ mode: 'closed' })}
                  />
                ) : null}
              </FormSheet>

              <FormSheet
                open={panelState.mode === 'convocation'}
                onOpenChange={(open) => {
                  if (!open) {
                    setPanelState({ mode: 'closed' });
                  }
                }}
                title={
                  panelState.mode === 'convocation'
                    ? `Convocatoria · ${formatSessionDate(panelState.session.sessionDate)} (${panelState.session.startTime})`
                    : 'Convocatoria'
                }
                description={
                  canEditSession
                    ? 'Convoca por correo a las personas de la lista y revisa el estado de cada envío.'
                    : 'Revisa el estado de la convocatoria y de cada envío.'
                }
                size="md"
                onRestoreFocus={restoreFocus}
              >
                {panelState.mode === 'convocation' ? (
                  <SessionConvocationPanel
                    key={panelState.session.id}
                    session={panelState.session}
                    onClose={() => setPanelState({ mode: 'closed' })}
                  />
                ) : null}
              </FormSheet>

              <FormSheet
                open={panelState.mode === 'evidences'}
                onOpenChange={(open) => {
                  if (!open) {
                    setPanelState({ mode: 'closed' });
                  }
                }}
                title={
                  panelState.mode === 'evidences'
                    ? `Evidencias · ${formatSessionDate(panelState.session.sessionDate)} (${panelState.session.startTime})`
                    : 'Evidencias'
                }
                description={
                  canEditSession
                    ? 'Sube fotos, capturas o documentos PDF de la sesión y consulta los ya registrados.'
                    : 'Consulta las fotos, capturas y documentos PDF registrados en la sesión.'
                }
                size="md"
                onRestoreFocus={restoreFocus}
              >
                {panelState.mode === 'evidences' ? (
                  <SessionEvidencesPanel
                    key={panelState.session.id}
                    session={panelState.session}
                    onClose={() => setPanelState({ mode: 'closed' })}
                  />
                ) : null}
              </FormSheet>

              {total > PAGE_SIZE && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>
                    Página {page} de {totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((current) => Math.max(1, current - 1))}
                    >
                      Anterior
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= totalPages}
                      onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                    >
                      Siguiente
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
