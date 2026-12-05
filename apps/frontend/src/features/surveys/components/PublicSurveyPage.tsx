import { useState } from 'react';
import type {
  ResponseChannelValue,
  SubmitInvitationResponseRequest,
  SubmitSessionResponseRequest,
} from '@sigoa/shared';
import { Logo } from '@/components/common/logo';
import { ApiError } from '@/lib/api-error';
import { usePublicSurvey } from '../hooks/use-public-survey';
import { useSubmitPublicResponse } from '../hooks/use-submit-public-response';
import { PublicSurveyForm } from './PublicSurveyForm';
import { PublicSurveyMessage } from './PublicSurveyMessage';

export interface PublicSurveyPageProps {
  readonly via: ResponseChannelValue;
  readonly token: string;
}

type TerminalState =
  | { readonly kind: 'submitted' }
  | { readonly kind: 'already-answered' }
  | { readonly kind: 'unavailable'; readonly message: string };

export function PublicSurveyPage({ via, token }: PublicSurveyPageProps) {
  const query = usePublicSurvey(via, token);
  const submitMutation = useSubmitPublicResponse(via, token);
  const [terminalState, setTerminalState] = useState<TerminalState | null>(null);
  const [serverErrorMessage, setServerErrorMessage] = useState<string | null>(null);

  if (terminalState?.kind === 'submitted') {
    return (
      <PublicSurveyMessage
        tone="success"
        title="Gracias, registramos tu respuesta"
        description="Tu participación ha sido guardada de forma segura."
      />
    );
  }

  if (terminalState?.kind === 'already-answered') {
    return (
      <PublicSurveyMessage
        tone="info"
        title="Respuesta ya registrada"
        description="Ya registramos tu respuesta"
      />
    );
  }

  if (terminalState?.kind === 'unavailable') {
    return (
      <PublicSurveyMessage
        tone="info"
        title="Encuesta no disponible"
        description={terminalState.message}
      />
    );
  }

  if (query.isPending) {
    return (
      <main
        aria-label="Encuesta pública"
        className="flex min-h-screen flex-col items-center bg-background px-4 py-8 text-foreground"
      >
        <div role="status" aria-busy="true" className="surface w-full max-w-xl space-y-4 p-6">
          <Logo variant="horizontal" size={36} />
          <div className="h-6 w-2/3 animate-pulse rounded bg-muted" />
          <div className="h-4 w-full animate-pulse rounded bg-muted" />
          <div className="h-24 w-full animate-pulse rounded bg-muted" />
          <p className="text-body text-muted-foreground">Cargando encuesta…</p>
        </div>
      </main>
    );
  }

  if (query.isError) {
    const err = query.error;
    if (err instanceof ApiError && err.status === 409) {
      return (
        <PublicSurveyMessage
          tone="info"
          title="Respuesta ya registrada"
          description={err.message || 'Ya registramos tu respuesta'}
        />
      );
    }
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) {
      return (
        <PublicSurveyMessage
          tone="info"
          title="Encuesta no disponible"
          description={err.message || 'La encuesta no está disponible'}
        />
      );
    }

    const retryMessage =
      err instanceof ApiError
        ? err.message
        : 'No fue posible cargar la encuesta. Verifica tu conexión e inténtalo nuevamente.';

    return (
      <PublicSurveyMessage
        tone="danger"
        title="No pudimos cargar la encuesta"
        description={retryMessage}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }

  const survey = query.data;
  if (!survey) {
    return null;
  }

  const handleSubmit = async (
    payload: SubmitInvitationResponseRequest | SubmitSessionResponseRequest,
  ) => {
    setServerErrorMessage(null);
    try {
      await submitMutation.mutateAsync(payload);
      submitMutation.reset();
      setTerminalState({ kind: 'submitted' });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 409) {
          setTerminalState({ kind: 'already-answered' });
          return;
        }
        if (error.status === 404) {
          setTerminalState({
            kind: 'unavailable',
            message: error.message || 'La encuesta no está disponible',
          });
          return;
        }
        setServerErrorMessage(error.message);
        return;
      }
      setServerErrorMessage(
        'Ocurrió un error al enviar tu respuesta. Inténtalo nuevamente en unos segundos.',
      );
    }
  };

  return (
    <main
      aria-label="Encuesta pública"
      className="flex min-h-screen flex-col items-center bg-background px-4 py-6 text-foreground sm:py-10"
    >
      <div className="w-full max-w-xl space-y-6">
        <header className="surface space-y-3 p-5 sm:p-6">
          <Logo variant="horizontal" size={36} />
          <div className="space-y-1">
            <h1 className="text-h2 font-bold tracking-tight text-foreground break-words">
              {survey.title}
            </h1>
            <p className="text-body text-muted-foreground">
              Responde cada sección y presiona «Enviar respuesta» al finalizar.
            </p>
          </div>
        </header>

        <PublicSurveyForm
          survey={survey}
          isSubmitting={submitMutation.isPending}
          serverErrorMessage={serverErrorMessage}
          onSubmit={handleSubmit}
        />
      </div>
    </main>
  );
}
