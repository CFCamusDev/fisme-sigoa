import { useId } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AUDIT_ACTION_VALUES } from '@sigoa/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  auditFiltersFormSchema,
  EMPTY_AUDIT_FILTERS,
  type AuditFiltersFormValues,
} from '../schemas/audit-filters';
import { AUDIT_ACTION_LABELS } from '../types/audit-action-labels';

export interface AuditFiltersFormProps {
  readonly disabled?: boolean;
  readonly onApply: (values: AuditFiltersFormValues) => void;
  readonly onClear: () => void;
}

/** Filtros de la consulta: usuario, entidad, acción y rango de fechas (RF-071, CA1). */
export function AuditFiltersForm({ disabled = false, onApply, onClear }: AuditFiltersFormProps) {
  const ids = { actor: useId(), entity: useId(), action: useId(), from: useId(), to: useId() };
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AuditFiltersFormValues>({
    resolver: zodResolver(auditFiltersFormSchema),
    defaultValues: EMPTY_AUDIT_FILTERS,
  });

  return (
    <form
      noValidate
      aria-label="Filtros de auditoría"
      onSubmit={handleSubmit((values) => onApply(values))}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-2">
          <Label htmlFor={ids.actor}>Usuario</Label>
          <Input
            id={ids.actor}
            placeholder="Identificador del usuario"
            aria-invalid={errors.actor ? 'true' : undefined}
            aria-describedby={errors.actor ? `${ids.actor}-error` : undefined}
            disabled={disabled}
            {...register('actor')}
          />
          {errors.actor && (
            <p id={`${ids.actor}-error`} role="alert" className="text-small text-destructive">
              {errors.actor.message}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={ids.entity}>Entidad</Label>
          <Input
            id={ids.entity}
            placeholder="Ej. Parameter"
            aria-invalid={errors.entity ? 'true' : undefined}
            aria-describedby={errors.entity ? `${ids.entity}-error` : undefined}
            disabled={disabled}
            {...register('entity')}
          />
          {errors.entity && (
            <p id={`${ids.entity}-error`} role="alert" className="text-small text-destructive">
              {errors.entity.message}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={ids.action}>Acción</Label>
          <Select id={ids.action} disabled={disabled} {...register('action')}>
            <option value="">Todas</option>
            {AUDIT_ACTION_VALUES.map((action) => (
              <option key={action} value={action}>
                {AUDIT_ACTION_LABELS[action]}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={ids.from}>Desde</Label>
          <Input
            id={ids.from}
            type="date"
            aria-invalid={errors.from ? 'true' : undefined}
            disabled={disabled}
            {...register('from')}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={ids.to}>Hasta</Label>
          <Input
            id={ids.to}
            type="date"
            aria-invalid={errors.to ? 'true' : undefined}
            aria-describedby={errors.to ? `${ids.to}-error` : undefined}
            disabled={disabled}
            {...register('to')}
          />
          {errors.to && (
            <p id={`${ids.to}-error`} role="alert" className="text-small text-destructive">
              {errors.to.message}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={disabled}>
          Filtrar
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => {
            reset(EMPTY_AUDIT_FILTERS);
            onClear();
          }}
        >
          Limpiar
        </Button>
      </div>
    </form>
  );
}
