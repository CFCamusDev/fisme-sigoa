import { useId, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert } from 'lucide-react';
import {
  createImprovementPlanRequestSchema,
  type CreateImprovementPlanRequestDto,
  type ImprovementPlanDto,
} from '@sigoa/shared';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError } from '@/lib/api-error';
import { formatDate } from '@/lib/date';
import { formatActionCodeLabel } from '@/lib/document-labels';
import { cn } from '@/lib/utils';
import { useCreateImprovementPlan, useImprovementActions } from '../hooks';

export interface CreateImprovementPlanFormProps {
  readonly onCancel: () => void;
  readonly onCreated: (plan: ImprovementPlanDto) => void;
}

export function CreateImprovementPlanForm({ onCancel, onCreated }: CreateImprovementPlanFormProps) {
  const uid = useId();
  const [formError, setFormError] = useState<string | null>(null);
  const actionsQuery = useImprovementActions({
    status: 'IDENTIFIED',
    withoutPlan: true,
    pageSize: 100,
  });
  const createMutation = useCreateImprovementPlan();

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateImprovementPlanRequestDto>({
    resolver: zodResolver(createImprovementPlanRequestSchema),
    defaultValues: {
      year: new Date().getFullYear(),
      actionIds: [],
    },
  });

  async function onSubmit(values: CreateImprovementPlanRequestDto) {
    setFormError(null);
    try {
      const created = await createMutation.mutateAsync(values);
      onCreated(created);
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError('No se pudo crear el plan de mejora.');
      }
    }
  }

  const actions = actionsQuery.data?.items ?? [];
  const yearId = `${uid}-year`;

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      noValidate
      aria-label="Crear plan de mejora"
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-6"
    >
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Nuevo plan de mejora</h2>
        <p className="text-sm text-muted-foreground">
          Agrupa las acciones Identificadas del periodo (semestres I y II) en un plan en Borrador.
        </p>
      </div>

      {formError && (
        <Alert variant="danger">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <div className="max-w-xs space-y-1.5">
        <Label htmlFor={yearId}>Año del plan</Label>
        <Input
          id={yearId}
          type="number"
          min={2000}
          max={2100}
          aria-invalid={!!errors.year}
          aria-describedby={errors.year ? `${yearId}-error` : undefined}
          className={cn(errors.year && 'border-destructive focus-visible:ring-destructive')}
          {...register('year', { valueAsNumber: true })}
        />
        {errors.year && (
          <p id={`${yearId}-error`} role="alert" className="text-xs text-destructive">
            {errors.year.message}
          </p>
        )}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-foreground">
          Acciones Identificadas sin plan
        </legend>

        {actionsQuery.isLoading && (
          <p className="text-sm text-muted-foreground">Cargando acciones disponibles…</p>
        )}

        {actionsQuery.isError && (
          <Alert variant="danger">
            <CircleAlert aria-hidden="true" />
            <AlertDescription>
              No se pudieron cargar las acciones de mejora disponibles.
            </AlertDescription>
          </Alert>
        )}

        {!actionsQuery.isLoading && !actionsQuery.isError && actions.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No hay acciones Identificadas disponibles sin plan.
          </p>
        )}

        {actions.length > 0 && (
          <Controller
            control={control}
            name="actionIds"
            render={({ field }) => (
              <div className="divide-y divide-border rounded-md border border-border">
                {actions.map((action) => {
                  const checked = field.value.includes(action.id);
                  const checkboxId = `${uid}-action-${action.id}`;
                  return (
                    <div
                      key={action.id}
                      className="flex items-start gap-3 p-3 text-sm hover:bg-muted/50"
                    >
                      <input
                        id={checkboxId}
                        type="checkbox"
                        className="mt-1 size-4 accent-primary"
                        checked={checked}
                        onChange={(event) => {
                          if (event.target.checked) {
                            field.onChange([...field.value, action.id]);
                          } else {
                            field.onChange(field.value.filter((id) => id !== action.id));
                          }
                        }}
                      />
                      <label htmlFor={checkboxId} className="flex-1 cursor-pointer space-y-0.5">
                        <span className="block font-medium text-foreground">
                          {formatActionCodeLabel(action.code)} — {action.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          Plazo: {formatDate(action.deadline)} · Metas: {action.goals}
                        </span>
                      </label>
                    </div>
                  );
                })}
              </div>
            )}
          />
        )}

        {errors.actionIds && (
          <p role="alert" className="text-xs text-destructive">
            {errors.actionIds.message}
          </p>
        )}
      </fieldset>

      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={createMutation.isPending}
        >
          Cancelar
        </Button>
        <Button type="submit" disabled={createMutation.isPending || actions.length === 0}>
          {createMutation.isPending ? 'Creando…' : 'Crear plan'}
        </Button>
      </div>
    </form>
  );
}
