import { useRef, useState } from 'react';
import {
  INDICATOR_DEFAULT_COUNT,
  INDICATOR_MAX_COUNT,
  defineIndicatorsRequestSchema,
  type DefineIndicatorsRequestDto,
  type IndicatorCalculationModeDto,
  type IndicatorMappingDto,
  type IndicatorMappingModeDto,
  type InstrumentCriterionDto,
  type InstrumentDto,
} from '@sigoa/shared';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useDefineIndicators, useIndicatorMapping } from '../hooks';
import { getCriterionNoun, type CriterionNoun } from '../lib/format-criteria-count';
import { getInstrumentErrorMessage } from '../lib/instrument-error-message';

export interface IndicatorMappingPanelProps {
  readonly instrument: InstrumentDto;
  readonly readOnly: boolean;
  readonly hasUnsavedCriteriaChanges: boolean;
}

const SCORE_FORMATTER = new Intl.NumberFormat('es-PE', {
  maximumFractionDigits: 2,
});

function inferInitialMode(
  mapping: IndicatorMappingDto,
  criteriaCount: number,
): IndicatorMappingModeDto {
  if (mapping.indicators.length === 0) {
    return 'ONE_TO_ONE';
  }
  const isOneToOne =
    mapping.indicators.length === criteriaCount &&
    mapping.indicators.every(
      (indicator) => indicator.criterionIds.length === 1 && indicator.calculationMode === 'SUM',
    );
  return isOneToOne ? 'ONE_TO_ONE' : 'GROUPED';
}

function buildAssignmentsFromMapping(mapping: IndicatorMappingDto): Record<string, string> {
  const assignments: Record<string, string> = {};
  mapping.indicators.forEach((indicator, index) => {
    for (const criterionId of indicator.criterionIds) {
      assignments[criterionId] = String(index);
    }
  });
  return assignments;
}

function formatCode(index: number): string {
  return `ID${String(index + 1).padStart(2, '0')}`;
}

function clampIndicatorCount(value: number, maxCount: number): number {
  if (maxCount < 1) {
    return 1;
  }
  return Math.max(1, Math.min(value, maxCount));
}

function buildMappingSyncKey(instrumentId: string, mapping: IndicatorMappingDto): string {
  const indicatorSignature = mapping.indicators
    .map(
      (indicator) =>
        `${indicator.code}:${indicator.calculationMode}:${indicator.criterionIds.join(',')}`,
    )
    .join('|');
  const attrSignature = mapping.availableAttributes.map((attr) => attr.id).join(',');
  return `${instrumentId}::${mapping.attributeId ?? ''}::${indicatorSignature}::${attrSignature}`;
}

interface IndicatorMappingContentProps {
  readonly instrumentId: string;
  readonly noun: CriterionNoun;
  readonly sortedCriteria: readonly InstrumentCriterionDto[];
  readonly mapping: IndicatorMappingDto;
  readonly readOnly: boolean;
  readonly hasUnsavedCriteriaChanges: boolean;
}

function IndicatorMappingContent({
  instrumentId,
  noun,
  sortedCriteria,
  mapping,
  readOnly,
  hasUnsavedCriteriaChanges,
}: IndicatorMappingContentProps) {
  const defineMutation = useDefineIndicators(instrumentId);
  const saveInFlightRef = useRef(false);

  const maxAllowedIndicators = Math.min(INDICATOR_MAX_COUNT, Math.max(1, sortedCriteria.length));
  const initialMode = inferInitialMode(mapping, sortedCriteria.length);

  const [mode, setMode] = useState<IndicatorMappingModeDto>(initialMode);
  const [attributeId, setAttributeId] = useState<string>(
    () =>
      mapping.attributeId ??
      (mapping.availableAttributes.length === 1
        ? mapping.availableAttributes[0]!.id
        : (mapping.availableAttributes[0]?.id ?? '')),
  );
  const [calculationMode, setCalculationMode] = useState<IndicatorCalculationModeDto>(
    () => mapping.indicators[0]?.calculationMode ?? 'SUM',
  );
  const [indicatorCount, setIndicatorCount] = useState<number>(() =>
    mapping.indicators.length > 0 && initialMode === 'GROUPED'
      ? clampIndicatorCount(mapping.indicators.length, maxAllowedIndicators)
      : clampIndicatorCount(INDICATOR_DEFAULT_COUNT, maxAllowedIndicators),
  );
  const [assignments, setAssignments] = useState<Record<string, string>>(() =>
    buildAssignmentsFromMapping(mapping),
  );
  const [formError, setFormError] = useState<string | null>(null);

  const controlsDisabled = readOnly || hasUnsavedCriteriaChanges || defineMutation.isPending;

  const criterionById = new Map(sortedCriteria.map((criterion) => [criterion.id, criterion]));
  const unmappedCriteria = mapping.unmappedCriterionIds
    .map((id) => criterionById.get(id))
    .filter((criterion): criterion is NonNullable<typeof criterion> => criterion !== undefined);

  const handleModeChange = (nextMode: IndicatorMappingModeDto) => {
    setMode(nextMode);
    setFormError(null);
    if (nextMode === 'GROUPED') {
      const nextCount =
        mapping.indicators.length > 0 && initialMode === 'GROUPED'
          ? clampIndicatorCount(mapping.indicators.length, maxAllowedIndicators)
          : clampIndicatorCount(INDICATOR_DEFAULT_COUNT, maxAllowedIndicators);
      setIndicatorCount(nextCount);
    }
  };

  const handleIndicatorCountChange = (rawValue: string) => {
    const parsed = Number.parseInt(rawValue, 10);
    if (Number.isNaN(parsed)) {
      return;
    }
    const clamped = clampIndicatorCount(parsed, maxAllowedIndicators);
    setIndicatorCount(clamped);
    setAssignments((prev) => {
      const next: Record<string, string> = {};
      for (const [criterionId, assignedIndex] of Object.entries(prev)) {
        const idx = Number.parseInt(assignedIndex, 10);
        if (!Number.isNaN(idx) && idx < clamped) {
          next[criterionId] = assignedIndex;
        }
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (saveInFlightRef.current || defineMutation.isPending) {
      return;
    }

    setFormError(null);

    let candidatePayload: DefineIndicatorsRequestDto;
    if (mode === 'ONE_TO_ONE') {
      candidatePayload = {
        mode: 'ONE_TO_ONE',
        attributeId,
      };
    } else {
      const groups: Array<{ criterionIds: string[] }> = Array.from(
        { length: indicatorCount },
        () => ({ criterionIds: [] }),
      );
      for (const criterion of sortedCriteria) {
        const assigned = assignments[criterion.id];
        if (assigned === undefined || assigned === '') {
          continue;
        }
        const index = Number.parseInt(assigned, 10);
        if (!Number.isNaN(index) && index >= 0 && index < groups.length) {
          groups[index]!.criterionIds.push(criterion.id);
        }
      }

      while (groups.length > 0 && groups[groups.length - 1]!.criterionIds.length === 0) {
        groups.pop();
      }

      candidatePayload = {
        mode: 'GROUPED',
        attributeId,
        calculationMode,
        indicators: groups,
      };
    }

    const validation = defineIndicatorsRequestSchema.safeParse(candidatePayload);
    if (!validation.success) {
      setFormError(
        validation.error.issues[0]?.message ?? 'Revisa los datos del mapeo antes de guardar.',
      );
      return;
    }

    saveInFlightRef.current = true;
    try {
      await defineMutation.mutateAsync({
        instrumentId,
        payload: validation.data,
      });
    } catch (error) {
      setFormError(getInstrumentErrorMessage(error, 'No se pudo guardar el mapeo de indicadores.'));
    } finally {
      saveInFlightRef.current = false;
    }
  };

  return (
    <section
      aria-labelledby="indicator-mapping-heading"
      className="space-y-5 rounded-lg border border-border bg-card p-6 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 id="indicator-mapping-heading" className="text-lg font-semibold">
            Indicadores del AG
          </h2>
          <p className="text-sm text-muted-foreground">
            Relaciona los {noun.plural} del instrumento con los indicadores del atributo del
            graduado.
          </p>
        </div>
        <StatusBadge
          status={mapping.complete ? 'APPROVED' : 'RETURNED'}
          label={mapping.complete ? 'Mapeo completo' : 'Mapeo incompleto'}
        />
      </div>

      {!readOnly && hasUnsavedCriteriaChanges ? (
        <Alert variant="warning">
          <AlertDescription>Guarda los {noun.plural} antes de mapear.</AlertDescription>
        </Alert>
      ) : null}

      {!readOnly && mapping.availableAttributes.length === 0 ? (
        <EmptyState
          title="Sin atributo del graduado disponible"
          description="El curso no tiene un AG de medición directa en el Plan Assessment del semestre."
        />
      ) : null}

      {!readOnly && mapping.availableAttributes.length > 0 ? (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="indicator-attribute-select">Atributo del graduado</Label>
              <Select
                id="indicator-attribute-select"
                value={attributeId}
                disabled={controlsDisabled}
                onChange={(event) => {
                  setAttributeId(event.target.value);
                  setFormError(null);
                }}
              >
                {mapping.availableAttributes.map((attr) => (
                  <option key={attr.id} value={attr.id}>
                    {attr.code} — {attr.name}
                  </option>
                ))}
              </Select>
            </div>

            <fieldset className="space-y-1.5" disabled={controlsDisabled}>
              <legend className="text-sm font-medium">Modo de mapeo</legend>
              <div className="flex flex-wrap gap-4 pt-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="indicator-mapping-mode"
                    value="ONE_TO_ONE"
                    checked={mode === 'ONE_TO_ONE'}
                    onChange={() => handleModeChange('ONE_TO_ONE')}
                  />
                  <span>1 {noun.singular} = 1 indicador</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="indicator-mapping-mode"
                    value="GROUPED"
                    checked={mode === 'GROUPED'}
                    onChange={() => handleModeChange('GROUPED')}
                  />
                  <span>Varios {noun.plural} por indicador</span>
                </label>
              </div>
            </fieldset>
          </div>

          {mode === 'GROUPED' ? (
            <div className="space-y-4 rounded-md border border-border p-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="indicator-calculation-mode">Modo de cálculo</Label>
                  <Select
                    id="indicator-calculation-mode"
                    value={calculationMode}
                    disabled={controlsDisabled}
                    onChange={(event) =>
                      setCalculationMode(event.target.value as IndicatorCalculationModeDto)
                    }
                  >
                    <option value="SUM">Suma</option>
                    <option value="AVERAGE">Promedio</option>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="indicator-count-input">N.º de indicadores</Label>
                  <Input
                    id="indicator-count-input"
                    type="number"
                    min={1}
                    max={maxAllowedIndicators}
                    value={indicatorCount}
                    disabled={controlsDisabled}
                    onChange={(event) => handleIndicatorCountChange(event.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium">Asignación de {noun.plural}</p>
                <div className="divide-y divide-border rounded-md border border-border">
                  {sortedCriteria.map((criterion) => {
                    const selectId = `criterion-indicator-${criterion.id}`;
                    return (
                      <div
                        key={criterion.id}
                        className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <label htmlFor={selectId} className="text-sm">
                          <span className="font-medium">{criterion.order}.</span>{' '}
                          {criterion.description}
                        </label>
                        <Select
                          id={selectId}
                          aria-label={`Indicador para ${noun.singular} ${criterion.order}`}
                          className="sm:w-44"
                          value={assignments[criterion.id] ?? ''}
                          disabled={controlsDisabled}
                          onChange={(event) => {
                            const value = event.target.value;
                            setAssignments((prev) => ({
                              ...prev,
                              [criterion.id]: value,
                            }));
                            setFormError(null);
                          }}
                        >
                          <option value="">Sin indicador</option>
                          {Array.from({ length: indicatorCount }, (_, idx) => (
                            <option key={idx} value={String(idx)}>
                              {formatCode(idx)}
                            </option>
                          ))}
                        </Select>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {formError ? (
            <Alert variant="danger">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex justify-end">
            <Button
              type="button"
              disabled={controlsDisabled}
              aria-busy={defineMutation.isPending}
              onClick={() => void handleSave()}
            >
              {defineMutation.isPending ? 'Guardando mapeo…' : 'Guardar mapeo'}
            </Button>
          </div>
        </div>
      ) : null}

      {unmappedCriteria.length > 0 ? (
        <Alert variant="warning" aria-live="polite">
          <AlertTitle>{noun.capitalizedPlural} sin indicador</AlertTitle>
          <AlertDescription>
            <p>
              Estos {noun.plural} no tienen indicador y el instrumento no podrá enviarse a
              aprobación:
            </p>
            <ul className="mt-1 list-disc pl-5">
              {unmappedCriteria.map((criterion) => (
                <li key={criterion.id}>
                  {criterion.order}. {criterion.description}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      {mapping.indicators.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Código</th>
                <th className="px-4 py-2.5">{noun.capitalizedPlural}</th>
                <th className="px-4 py-2.5">Modo</th>
                <th className="px-4 py-2.5 text-right">Puntaje máximo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {mapping.indicators.map((indicator) => {
                const criterionOrders = indicator.criterionIds
                  .map((id) => criterionById.get(id)?.order)
                  .filter((order): order is number => order !== undefined)
                  .join(', ');
                return (
                  <tr key={indicator.id}>
                    <td className="px-4 py-2.5 font-medium">{indicator.code}</td>
                    <td className="px-4 py-2.5">
                      {criterionOrders.length > 0 ? criterionOrders : `Sin ${noun.plural}`}
                    </td>
                    <td className="px-4 py-2.5">
                      {indicator.calculationMode === 'SUM' ? 'Suma' : 'Promedio'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold">
                      {SCORE_FORMATTER.format(indicator.maxScore)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : readOnly ? (
        <p className="text-sm text-muted-foreground">
          No hay indicadores configurados para este instrumento.
        </p>
      ) : null}
    </section>
  );
}

export function IndicatorMappingPanel({
  instrument,
  readOnly,
  hasUnsavedCriteriaChanges,
}: IndicatorMappingPanelProps) {
  const query = useIndicatorMapping(instrument.id);
  const noun = getCriterionNoun(instrument.type);
  const sortedCriteria = [...instrument.criteria].sort((a, b) => a.order - b.order);

  if (sortedCriteria.length === 0) {
    return (
      <section
        aria-labelledby="indicator-mapping-heading"
        className="space-y-4 rounded-lg border border-border bg-card p-6 text-card-foreground"
      >
        <h2 id="indicator-mapping-heading" className="text-lg font-semibold">
          Indicadores del AG
        </h2>
        <EmptyState
          title={`Sin ${noun.plural} guardados`}
          description={`Define y guarda los ${noun.plural} antes de mapear indicadores.`}
        />
      </section>
    );
  }

  if (query.isPending) {
    return (
      <section
        aria-labelledby="indicator-mapping-heading"
        className="space-y-4 rounded-lg border border-border bg-card p-6 text-card-foreground"
      >
        <h2 id="indicator-mapping-heading" className="text-lg font-semibold">
          Indicadores del AG
        </h2>
        <LoadingState message="Cargando mapeo de indicadores…" />
      </section>
    );
  }

  if (query.isError || !query.data) {
    return (
      <section
        aria-labelledby="indicator-mapping-heading"
        className="space-y-4 rounded-lg border border-border bg-card p-6 text-card-foreground"
      >
        <h2 id="indicator-mapping-heading" className="text-lg font-semibold">
          Indicadores del AG
        </h2>
        <ErrorState
          title="No se pudieron cargar los indicadores"
          message={getInstrumentErrorMessage(
            query.error,
            'Ocurrió un error al consultar el mapeo de indicadores.',
          )}
          onRetry={() => void query.refetch()}
        />
      </section>
    );
  }

  return (
    <IndicatorMappingContent
      key={buildMappingSyncKey(instrument.id, query.data)}
      instrumentId={instrument.id}
      noun={noun}
      sortedCriteria={sortedCriteria}
      mapping={query.data}
      readOnly={readOnly}
      hasUnsavedCriteriaChanges={hasUnsavedCriteriaChanges}
    />
  );
}
