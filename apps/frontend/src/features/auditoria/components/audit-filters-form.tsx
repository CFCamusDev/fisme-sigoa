import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AUDIT_ACTION_VALUES, AUDIT_ENTITY_TYPE_LABELS } from '@sigoa/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useAuditActors } from '../hooks/use-audit-actors';
import {
  auditFiltersFormSchema,
  EMPTY_AUDIT_FILTERS,
  type AuditFiltersFormValues,
} from '../schemas/audit-filters';
import { AUDIT_ACTION_LABELS } from '../types/audit-action-labels';

const SORTED_ENTITY_OPTIONS = Object.entries(AUDIT_ENTITY_TYPE_LABELS).sort(([, a], [, b]) =>
  a.localeCompare(b, 'es-PE'),
);

function shortenActorId(actorId: string): string {
  return actorId.length > 12 ? `${actorId.slice(0, 8)}…` : actorId;
}

export interface AuditFiltersFormProps {
  readonly disabled?: boolean;
  readonly initialActor?: string;
  readonly resolvedActorName?: string | null;
  readonly onApply: (values: AuditFiltersFormValues) => void;
  readonly onClear: () => void;
}

/** Filtros de la consulta: usuario por nombre, entidad en español, acción y rango de fechas (RF-071, CA1, HU-096). */
export function AuditFiltersForm({
  disabled = false,
  initialActor,
  resolvedActorName,
  onApply,
  onClear,
}: AuditFiltersFormProps) {
  const ids = {
    actor: useId(),
    actorList: useId(),
    entity: useId(),
    action: useId(),
    from: useId(),
    to: useId(),
  };

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<AuditFiltersFormValues>({
    resolver: zodResolver(auditFiltersFormSchema),
    defaultValues: {
      ...EMPTY_AUDIT_FILTERS,
      ...(initialActor ? { actor: initialActor } : {}),
    },
  });

  const actorValue = watch('actor');
  const [actorDropdownOpen, setActorDropdownOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const actorsQuery = useAuditActors(searchText, !disabled);
  const actorOptions = useMemo(() => actorsQuery.data?.items ?? [], [actorsQuery.data?.items]);

  useEffect(() => {
    if (!initialActor) {
      return;
    }
    setValue('actor', initialActor);
  }, [initialActor, setValue]);

  const fallbackActorLabel = useMemo(() => {
    if (!actorValue) {
      return '';
    }
    const found = actorOptions.find((item) => item.id === actorValue);
    if (found) {
      return found.name;
    }
    if (selectedLabel) {
      return selectedLabel;
    }
    if (resolvedActorName) {
      return resolvedActorName;
    }
    return shortenActorId(actorValue);
  }, [actorOptions, actorValue, resolvedActorName, selectedLabel]);

  const displayValue = actorDropdownOpen
    ? searchText
    : actorValue
      ? fallbackActorLabel
      : searchText;

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setActorDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  function selectActor(id: string, name: string | null) {
    setValue('actor', id, { shouldDirty: true, shouldValidate: true });
    setSelectedLabel(name);
    setSearchText(name ?? '');
    setActorDropdownOpen(false);
    setActiveIndex(-1);
  }

  return (
    <form
      noValidate
      aria-label="Filtros de auditoría"
      onSubmit={handleSubmit((values) => onApply(values))}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <input type="hidden" {...register('actor')} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div ref={containerRef} className="relative space-y-2">
          <Label htmlFor={ids.actor}>Usuario</Label>
          <Input
            id={ids.actor}
            role="combobox"
            aria-expanded={actorDropdownOpen}
            aria-controls={ids.actorList}
            aria-autocomplete="list"
            aria-invalid={errors.actor ? 'true' : undefined}
            aria-describedby={errors.actor ? `${ids.actor}-error` : undefined}
            placeholder="Buscar usuario…"
            disabled={disabled}
            value={displayValue}
            onFocus={() => {
              setSearchText('');
              setActiveIndex(-1);
              setActorDropdownOpen(true);
            }}
            onChange={(event) => {
              const next = event.target.value;
              setSearchText(next);
              setActiveIndex(-1);
              setActorDropdownOpen(true);
              if (next.trim() === '') {
                setValue('actor', '');
                setSelectedLabel(null);
              }
            }}
            onKeyDown={(event) => {
              if (!actorDropdownOpen) {
                if (event.key === 'ArrowDown') {
                  setActorDropdownOpen(true);
                }
                return;
              }
              if (event.key === 'Escape') {
                setActorDropdownOpen(false);
                return;
              }
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActiveIndex((prev) => Math.min(prev + 1, actorOptions.length - 1));
                return;
              }
              if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActiveIndex((prev) => Math.max(prev - 1, 0));
                return;
              }
              if (event.key === 'Enter' && activeIndex >= 0 && actorOptions[activeIndex]) {
                event.preventDefault();
                const option = actorOptions[activeIndex];
                selectActor(option.id, option.name);
              }
            }}
          />
          {actorDropdownOpen && (
            <div
              id={ids.actorList}
              role="listbox"
              aria-label="Usuarios sugeridos"
              className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border border-border bg-card p-1 text-card-foreground shadow-md"
            >
              {actorsQuery.isPending ? (
                <p role="status" className="px-2 py-1.5 text-sm text-muted-foreground">
                  Cargando usuarios…
                </p>
              ) : actorsQuery.isError ? (
                <p role="alert" className="px-2 py-1.5 text-sm text-danger">
                  No se pudieron cargar los usuarios.
                </p>
              ) : actorOptions.length === 0 ? (
                <p className="px-2 py-1.5 text-sm text-muted-foreground">Sin coincidencias</p>
              ) : (
                <>
                  <button
                    type="button"
                    role="option"
                    aria-selected={actorValue === ''}
                    className="flex w-full rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                    onClick={() => selectActor('', null)}
                  >
                    Todos
                  </button>
                  {actorOptions.map((option, index) => (
                    <button
                      key={option.id}
                      type="button"
                      role="option"
                      aria-selected={actorValue === option.id}
                      className={`flex w-full rounded px-2 py-1.5 text-left text-sm text-foreground hover:bg-muted focus-visible:bg-muted focus-visible:outline-none ${
                        index === activeIndex ? 'bg-muted' : ''
                      }`}
                      onClick={() => selectActor(option.id, option.name)}
                    >
                      {option.name}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
          {errors.actor && (
            <p id={`${ids.actor}-error`} role="alert" className="text-small text-destructive">
              {errors.actor.message}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor={ids.entity}>Entidad</Label>
          <Select id={ids.entity} disabled={disabled} {...register('entity')}>
            <option value="">Todas</option>
            {SORTED_ENTITY_OPTIONS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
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
            setSearchText('');
            setSelectedLabel(null);
            setActorDropdownOpen(false);
            onClear();
          }}
        >
          Limpiar
        </Button>
      </div>
    </form>
  );
}
