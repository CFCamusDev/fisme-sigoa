import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { Logo } from '@/components/common/logo';
import { Button } from '@/components/ui/button';

export type PublicSurveyMessageTone = 'success' | 'info' | 'danger';

export interface PublicSurveyMessageProps {
  readonly title: string;
  readonly description: string;
  readonly tone?: PublicSurveyMessageTone;
  readonly onRetry?: () => void;
}

export function PublicSurveyMessage({
  title,
  description,
  tone = 'info',
  onRetry,
}: PublicSurveyMessageProps) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'danger' ? AlertCircle : Info;
  const iconClass =
    tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-destructive' : 'text-primary';
  const liveRole = tone === 'danger' ? 'alert' : 'status';

  return (
    <main
      aria-label="Encuesta pública"
      className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-8 text-foreground"
    >
      <div className="surface w-full max-w-xl space-y-5 p-6">
        <header className="border-b border-border pb-4">
          <Logo variant="horizontal" size={36} />
        </header>
        <section role={liveRole} className="space-y-3">
          <div className="flex items-start gap-3">
            <Icon className={`mt-0.5 size-6 shrink-0 ${iconClass}`} aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <h1 className="text-h2 font-bold tracking-tight text-foreground break-words">
                {title}
              </h1>
              <p className="text-body text-muted-foreground break-words">{description}</p>
            </div>
          </div>
          {onRetry ? (
            <div className="pt-2">
              <Button type="button" onClick={onRetry} className="w-full sm:w-auto">
                Reintentar
              </Button>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
