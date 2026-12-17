import { useId } from 'react';
import { Controller, useForm, type Control } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  improvementActionFormSchema,
  type ImprovementActionFormPayload,
  type ImprovementActionFormValues,
} from '../schemas/improvement-action-form';

export interface AttributeOption {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface ObjectiveOption {
  readonly id: string;
  readonly code: string;
  readonly statement: string;
}

export interface MemberOption {
  readonly id: string;
  readonly fullName: string;
  readonly degree: string;
}

export interface ImprovementActionFormProps {
  /** Resultado de AG de origen (llega por la búsqueda de la ruta). */
  readonly attributeResultId: string;
  readonly initialAttributeId?: string | undefined;
  readonly attributes: readonly AttributeOption[];
  readonly objectives: readonly ObjectiveOption[];
  readonly members: readonly MemberOption[];
  readonly isSubmitting: boolean;
  readonly serverError: string | null;
  readonly onSubmit: (payload: ImprovementActionFormPayload) => Promise<void>;
}

interface CheckboxGroupProps {
  readonly control: Control<ImprovementActionFormValues, unknown, ImprovementActionFormPayload>;
  readonly name: 'attributeIds' | 'objectiveIds';
  readonly legend: string;
  readonly options: readonly { id: string; label: string }[];
  readonly disabled: boolean;
  readonly error: string | undefined;
}

function CheckboxGroup({ control, name, legend, options, disabled, error }: CheckboxGroupProps) {
  const errorId = useId();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => {
        const selected: readonly string[] = field.value ?? [];
        return (
          <fieldset
            className="space-y-2"
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? errorId : undefined}
          >
            <legend className="text-label font-medium text-foreground">{legend}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {options.map((option) => (
                <label key={option.id} className="flex items-start gap-2 text-small">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 rounded border-border accent-primary"
                    disabled={disabled}
                    checked={selected.includes(option.id)}
                    onChange={(event) =>
                      field.onChange(
                        event.target.checked
                          ? [...selected, option.id]
                          : selected.filter((id) => id !== option.id),
                      )
                    }
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
            {error && (
              <p id={errorId} role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </fieldset>
        );
      }}
    />
  );
}

function FieldError({
  id,
  message,
}: {
  readonly id: string;
  readonly message: string | undefined;
}) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

/** Formulario de la acción de mejora: AG, OE, plazo, recursos, metas y responsable (RF-064, RN-090). */
export function ImprovementActionForm({
  attributeResultId,
  initialAttributeId,
  attributes,
  objectives,
  members,
  isSubmitting,
  serverError,
  onSubmit,
}: ImprovementActionFormProps) {
  const nameId = useId();
  const descriptionId = useId();
  const deadlineId = useId();
  const resourcesId = useId();
  const goalsId = useId();
  const responsibleId = useId();
  const nameErrorId = useId();
  const descriptionErrorId = useId();
  const deadlineErrorId = useId();
  const resourcesErrorId = useId();
  const goalsErrorId = useId();
  const responsibleErrorId = useId();

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ImprovementActionFormValues, unknown, ImprovementActionFormPayload>({
    resolver: zodResolver(improvementActionFormSchema),
    defaultValues: {
      sourceType: 'ATTRIBUTE_RESULT',
      attributeResultId,
      name: '',
      description: '',
      attributeIds: initialAttributeId ? [initialAttributeId] : [],
      objectiveIds: [],
      deadline: '',
      resources: '',
      goals: '',
      responsibleMemberId: '',
    },
  });

  const invalid = (message: string | undefined) => (message ? 'true' : undefined);

  return (
    <form
      noValidate
      aria-label="Registrar acción de mejora"
      onSubmit={handleSubmit(async (data) => {
        await onSubmit(data);
      })}
      className="space-y-5"
    >
      {serverError && (
        <Alert variant="danger">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor={nameId}>Nombre de la acción</Label>
        <Input
          id={nameId}
          maxLength={200}
          disabled={isSubmitting}
          aria-invalid={invalid(errors.name?.message)}
          aria-describedby={errors.name ? nameErrorId : undefined}
          {...register('name')}
        />
        <FieldError id={nameErrorId} message={errors.name?.message} />
      </div>

      <div className="space-y-2">
        <Label htmlFor={descriptionId}>Descripción</Label>
        <Textarea
          id={descriptionId}
          maxLength={4000}
          disabled={isSubmitting}
          aria-invalid={invalid(errors.description?.message)}
          aria-describedby={errors.description ? descriptionErrorId : undefined}
          {...register('description')}
        />
        <FieldError id={descriptionErrorId} message={errors.description?.message} />
      </div>

      <CheckboxGroup
        control={control}
        name="attributeIds"
        legend="Atributos del Graduado relacionados"
        options={attributes.map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` }))}
        disabled={isSubmitting}
        error={errors.attributeIds?.message ?? errors.attributeIds?.root?.message}
      />

      <CheckboxGroup
        control={control}
        name="objectiveIds"
        legend="Objetivos Educacionales relacionados"
        options={objectives.map((item) => ({
          id: item.id,
          label: `${item.code} · ${item.statement}`,
        }))}
        disabled={isSubmitting}
        error={errors.objectiveIds?.message ?? errors.objectiveIds?.root?.message}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={deadlineId}>Plazo</Label>
          <Input
            id={deadlineId}
            type="date"
            disabled={isSubmitting}
            aria-invalid={invalid(errors.deadline?.message)}
            aria-describedby={errors.deadline ? deadlineErrorId : undefined}
            {...register('deadline')}
          />
          <p className="text-xs text-muted-foreground">No puede ser anterior a hoy.</p>
          <FieldError id={deadlineErrorId} message={errors.deadline?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor={responsibleId}>Responsable</Label>
          <Select
            id={responsibleId}
            disabled={isSubmitting || members.length === 0}
            aria-invalid={invalid(errors.responsibleMemberId?.message)}
            aria-describedby={errors.responsibleMemberId ? responsibleErrorId : undefined}
            {...register('responsibleMemberId')}
          >
            <option value="">Selecciona un miembro del Comité</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {`${member.degree} ${member.fullName}`}
              </option>
            ))}
          </Select>
          <FieldError id={responsibleErrorId} message={errors.responsibleMemberId?.message} />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={resourcesId}>Recursos</Label>
        <Textarea
          id={resourcesId}
          maxLength={2000}
          disabled={isSubmitting}
          aria-invalid={invalid(errors.resources?.message)}
          aria-describedby={errors.resources ? resourcesErrorId : undefined}
          {...register('resources')}
        />
        <FieldError id={resourcesErrorId} message={errors.resources?.message} />
      </div>

      <div className="space-y-2">
        <Label htmlFor={goalsId}>Metas</Label>
        <Textarea
          id={goalsId}
          maxLength={2000}
          disabled={isSubmitting}
          aria-invalid={invalid(errors.goals?.message)}
          aria-describedby={errors.goals ? goalsErrorId : undefined}
          {...register('goals')}
        />
        <FieldError id={goalsErrorId} message={errors.goals?.message} />
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Registrando…' : 'Registrar acción'}
        </Button>
      </div>
    </form>
  );
}
