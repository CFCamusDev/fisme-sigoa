import { useState } from 'react';
import type { InstrumentDto, InstrumentSummaryDto } from '@sigoa/shared';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCopyInstrument, useExampleInstruments } from '../hooks';
import { formatCriterionQuantity } from '../lib/format-criteria-count';
import { formatInstrumentMaxScore } from '../lib/format-instrument-max-score';
import { formatInstrumentType, getInstrumentErrorMessage } from '../lib/instrument-error-message';

export interface InstrumentExamplePickerProps {
  readonly courseOfferingId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onCopied: (instrument: InstrumentDto) => void;
}

export function InstrumentExamplePicker({
  courseOfferingId,
  open,
  onOpenChange,
  onCopied,
}: InstrumentExamplePickerProps) {
  const examplesQuery = useExampleInstruments(open);
  const copyMutation = useCopyInstrument(courseOfferingId);
  const [selectedId, setSelectedId] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const examples: readonly InstrumentSummaryDto[] = examplesQuery.data?.items ?? [];
  const activeExample = examples.find((item) => item.id === selectedId) ?? examples[0] ?? null;

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setSelectedId('');
      setCustomTitle('');
      setErrorMessage(null);
    }
    onOpenChange(nextOpen);
  };

  const handleSelectExample = (example: InstrumentSummaryDto) => {
    setSelectedId(example.id);
    setCustomTitle('');
    setErrorMessage(null);
  };

  const handleCopy = async () => {
    if (!activeExample || copyMutation.isPending) {
      return;
    }

    setErrorMessage(null);
    const trimmedTitle = customTitle.trim();

    try {
      const copied = await copyMutation.mutateAsync({
        sourceInstrumentId: activeExample.id,
        courseOfferingId,
        ...(trimmedTitle.length > 0 ? { title: trimmedTitle } : {}),
      });
      onOpenChange(false);
      onCopied(copied);
    } catch (error) {
      setErrorMessage(
        getInstrumentErrorMessage(error, 'No se pudo copiar el instrumento de ejemplo.'),
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Usar un instrumento de ejemplo</DialogTitle>
          <DialogDescription>
            Elige una plantilla institucional para crear un borrador editable en este curso.
          </DialogDescription>
        </DialogHeader>

        {errorMessage ? (
          <Alert variant="danger" role="alert">
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        {examplesQuery.isPending ? (
          <LoadingState message="Cargando ejemplos institucionales…" />
        ) : examplesQuery.isError ? (
          <ErrorState
            title="No se pudieron cargar los ejemplos"
            message={getInstrumentErrorMessage(
              examplesQuery.error,
              'Ocurrió un error al consultar los ejemplos.',
            )}
            onRetry={() => void examplesQuery.refetch()}
          />
        ) : examples.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No hay instrumentos de ejemplo disponibles en este momento.
          </p>
        ) : (
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-foreground">Ejemplos disponibles</legend>
              <div className="space-y-2">
                {examples.map((example) => {
                  const isSelected = activeExample?.id === example.id;
                  const radioId = `example-radio-${example.id}`;
                  return (
                    <div
                      key={example.id}
                      className={`flex items-start gap-3 rounded-lg border p-3 transition-colors ${
                        isSelected
                          ? 'border-primary bg-muted/40'
                          : 'border-border bg-card hover:bg-muted/20'
                      }`}
                    >
                      <input
                        id={radioId}
                        type="radio"
                        name="instrument-example"
                        value={example.id}
                        checked={isSelected}
                        onChange={() => handleSelectExample(example)}
                        disabled={copyMutation.isPending}
                        className="mt-1"
                      />
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor={radioId}
                          className="block cursor-pointer font-medium text-foreground"
                        >
                          {example.title}
                        </label>
                        <div className="text-xs text-muted-foreground">
                          {formatInstrumentType(example.type)} ·{' '}
                          {formatCriterionQuantity(example.type, example.criteriaCount)} ·{' '}
                          {example.maxScore > 0
                            ? `Puntaje máximo ${formatInstrumentMaxScore(example.type, example.maxScore)}`
                            : formatInstrumentMaxScore(example.type, example.maxScore)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </fieldset>

            <div className="space-y-1.5">
              <Label htmlFor="copy-example-title">Título de la copia (opcional)</Label>
              <Input
                id="copy-example-title"
                value={customTitle}
                onChange={(event) => setCustomTitle(event.target.value)}
                placeholder={activeExample?.title ?? 'Título del instrumento'}
                disabled={copyMutation.isPending}
              />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={copyMutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!activeExample || copyMutation.isPending || examplesQuery.isPending}
          >
            {copyMutation.isPending ? 'Copiando…' : 'Copiar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
