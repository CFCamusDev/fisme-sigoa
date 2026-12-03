import { useEffect, useId, useRef, useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { ArrowDown, ArrowUp, Plus, Save, Trash2, X } from 'lucide-react';
import { editMinutesBodySchema, type EditMinutesBody, type MinutesDto } from '@sigoa/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useEditMinutes } from '../hooks/use-edit-minutes';
import { getMinutesErrorMessage } from '../lib/minutes-error-message';
import { MINUTES_CONTRIBUTION_KIND_LABELS } from '../lib/minutes-labels';

interface ContributionRow {
  /** Identificador del aporte existente; vacío en un aporte nuevo. */
  existingId: string;
  kind: MinutesDto['contributions'][number]['kind'];
  code: string;
  heading: string;
  text: string;
}

interface EditorValues {
  agenda: { item: string }[];
  contributions: ContributionRow[];
}

export interface MinutesEditorProps {
  readonly minutes: MinutesDto;
  /** Se invoca al guardar con éxito o al cancelar. */
  readonly onClose: () => void;
}

const TEXT_LIMIT = 20_000;

function toDefaultValues(minutes: MinutesDto): EditorValues {
  return {
    agenda: minutes.content.agenda.map((point) => ({ item: point.item })),
    contributions: minutes.contributions.map((c) => ({
      existingId: c.id,
      kind: c.kind,
      code: c.code ?? '',
      heading: c.heading,
      text: c.text,
    })),
  };
}

function toBody(values: EditorValues, expectedUpdatedAt: string): unknown {
  return {
    expectedUpdatedAt,
    agenda: values.agenda.map((point) => point.item),
    contributions: values.contributions.map((row) =>
      row.existingId
        ? { id: row.existingId, text: row.text }
        : { kind: row.kind, code: row.code, text: row.text },
    ),
  };
}

/**
 * Editor de la agenda y los aportes por OE y AG de un acta en Borrador (HU-043, CA1). Los
 * resultados, asistentes e información general no se editan aquí (CA2). Usa el `updatedAt` que tenía
 * el acta al abrir el editor: si otra persona guardó antes, el servidor responde 409 y se conserva lo
 * escrito para que pueda copiarse antes de cancelar y volver a abrir.
 */
export function MinutesEditor({ minutes, onClose }: MinutesEditorProps) {
  const mutation = useEditMinutes(minutes.sessionId);
  const [baseline] = useState(() => ({ updatedAt: minutes.updatedAt }));
  const [validationError, setValidationError] = useState<string | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  const targetSelectId = useId();
  const [selectedTarget, setSelectedTarget] = useState('');

  const { register, control, handleSubmit } = useForm<EditorValues>({
    defaultValues: toDefaultValues(minutes),
  });
  const agenda = useFieldArray({ control, name: 'agenda' });
  const contributions = useFieldArray({ control, name: 'contributions', keyName: 'fieldKey' });
  const watchedContributions = useWatch({ control, name: 'contributions' }) ?? [];

  const { isPending, isError, error, isSuccess } = mutation;
  const serverError = isError ? getMinutesErrorMessage(error) : null;
  const visibleError = validationError ?? serverError;

  useEffect(() => {
    if (isSuccess) {
      onClose();
    }
  }, [isSuccess, onClose]);

  useEffect(() => {
    if (visibleError) {
      alertRef.current?.focus();
    }
  }, [visibleError]);

  const usedKeys = new Set(
    watchedContributions
      .filter((row) => row.kind !== 'OPEN_QUESTION')
      .map((row) => `${row.kind}:${row.code}`),
  );
  const availableTargets = minutes.contributionTargets.filter(
    (target) => !usedKeys.has(`${target.kind}:${target.code}`),
  );

  const submit = handleSubmit((values) => {
    setValidationError(null);
    const parsed = editMinutesBodySchema.safeParse(toBody(values, baseline.updatedAt));
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues[0]?.message ?? 'Revisa los datos del acta antes de guardar.',
      );
      return;
    }
    const body: EditMinutesBody = parsed.data;
    mutation.mutate({ minutesId: minutes.id, body });
  });

  function addContribution() {
    const target = minutes.contributionTargets.find(
      (candidate) => `${candidate.kind}:${candidate.code}` === selectedTarget,
    );
    if (!target) {
      return;
    }
    contributions.append({
      existingId: '',
      kind: target.kind,
      code: target.code,
      heading: `${target.code} · ${target.title}`,
      text: '',
    });
    setSelectedTarget('');
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      aria-labelledby={headingId}
      noValidate
      className="space-y-4"
    >
      <h2 id={headingId} className="sr-only">
        Editar el acta
      </h2>

      {visibleError && (
        <Alert variant="danger" ref={alertRef} tabIndex={-1}>
          <AlertDescription>{visibleError}</AlertDescription>
        </Alert>
      )}

      <section
        aria-label="Editar la agenda"
        className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
      >
        <h3 className="text-base font-semibold">Agenda</h3>
        {agenda.fields.length === 0 && (
          <p className="text-muted-foreground text-sm">La agenda no tiene puntos.</p>
        )}
        <ol className="space-y-2">
          {agenda.fields.map((field, index) => (
            <li key={field.id} className="flex items-center gap-2">
              <span className="w-6 text-sm" aria-hidden="true">
                {index + 1}.
              </span>
              <Input
                aria-label={`Punto ${index + 1} de la agenda`}
                maxLength={500}
                disabled={isPending}
                {...register(`agenda.${index}.item` as const)}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Subir el punto ${index + 1}`}
                disabled={isPending || index === 0}
                onClick={() => agenda.swap(index, index - 1)}
              >
                <ArrowUp className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Bajar el punto ${index + 1}`}
                disabled={isPending || index === agenda.fields.length - 1}
                onClick={() => agenda.swap(index, index + 1)}
              >
                <ArrowDown className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={`Quitar el punto ${index + 1}`}
                disabled={isPending}
                onClick={() => agenda.remove(index)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ol>
        <Button
          type="button"
          variant="outline"
          disabled={isPending || agenda.fields.length >= 50}
          onClick={() => agenda.append({ item: '' })}
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>Agregar punto</span>
        </Button>
      </section>

      <section
        aria-label="Editar los aportes"
        className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
      >
        <h3 className="text-base font-semibold">Aportes</h3>
        {contributions.fields.length === 0 && (
          <p className="text-muted-foreground text-sm">El acta todavía no tiene aportes.</p>
        )}
        <ul className="space-y-4">
          {contributions.fields.map((field, index) => {
            const row = watchedContributions[index] ?? field;
            const textId = `${headingId}-text-${field.fieldKey}`;
            return (
              <li key={field.fieldKey} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={textId}>
                    {row.heading}{' '}
                    <span className="text-muted-foreground font-normal">
                      ({MINUTES_CONTRIBUTION_KIND_LABELS[row.kind]})
                    </span>
                  </Label>
                  {row.kind !== 'OPEN_QUESTION' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={`Quitar el aporte ${row.heading}`}
                      disabled={isPending}
                      onClick={() => contributions.remove(index)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
                <Textarea
                  id={textId}
                  rows={4}
                  maxLength={TEXT_LIMIT}
                  disabled={isPending}
                  {...register(`contributions.${index}.text` as const)}
                />
              </li>
            );
          })}
        </ul>

        {minutes.contributionTargets.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No hay un catálogo vigente de OE y AG para agregar aportes.
          </p>
        ) : availableTargets.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Ya agregaste un aporte para cada OE y AG del catálogo vigente.
          </p>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-64 flex-1 space-y-1">
              <Label htmlFor={targetSelectId}>Agregar aporte sobre un OE o AG</Label>
              <Select
                id={targetSelectId}
                value={selectedTarget}
                disabled={isPending}
                onChange={(event) => setSelectedTarget(event.target.value)}
              >
                <option value="">Selecciona un OE o AG</option>
                {availableTargets.map((target) => (
                  <option
                    key={`${target.kind}:${target.code}`}
                    value={`${target.kind}:${target.code}`}
                  >
                    {target.code} · {target.title}
                  </option>
                ))}
              </Select>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={isPending || selectedTarget === ''}
              onClick={addContribution}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Agregar aporte</span>
            </Button>
          </div>
        )}
      </section>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isPending} aria-busy={isPending}>
          <Save className="size-4" aria-hidden="true" />
          <span>{isPending ? 'Guardando…' : 'Guardar cambios'}</span>
        </Button>
        <Button type="button" variant="outline" disabled={isPending} onClick={onClose}>
          <X className="size-4" aria-hidden="true" />
          <span>Cancelar</span>
        </Button>
      </div>
    </form>
  );
}
