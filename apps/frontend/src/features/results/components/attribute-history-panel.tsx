import { useId, useState } from 'react';
import { LineChart as LineChartIcon } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AttributeHistoryPointDto } from '@sigoa/shared';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { StatusBadge } from '@/components/common/status-badge';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { ApiError } from '@/lib/api-error';
import { useAttributeHistory } from '../hooks';

export interface AttributeHistoryOption {
  readonly attributeId: string;
  readonly attributeCode: string;
  readonly attributeName: string;
}

export interface AttributeHistoryPanelProps {
  readonly attributes: readonly AttributeHistoryOption[];
}

const PERCENT_FORMATTER = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const CHART_HEIGHT = 280;

function formatPercent(value: number): string {
  return `${PERCENT_FORMATTER.format(value)} %`;
}

function getHistoryErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return 'No tienes permiso para ver los resultados por AG.';
    }
    if (error.status === 404) {
      return 'El Atributo del Graduado seleccionado no existe.';
    }
  }
  return 'No se pudo cargar el histórico. Inténtalo nuevamente.';
}

function describeSeries(code: string, points: readonly AttributeHistoryPointDto[]): string {
  const values = points
    .map(
      (point) =>
        `${point.semesterCode}: logro ${formatPercent(point.combinedAchievement)}, meta ${formatPercent(point.target)}`,
    )
    .join('; ');
  return `Evolución del logro combinado de ${code} por semestre frente a su meta. ${values}.`;
}

/**
 * Evolución de un AG por semestre con su meta como referencia (HU-063, CA1). El gráfico va
 * acompañado de una tabla con los mismos datos: el estado nunca depende solo del color.
 */
export function AttributeHistoryPanel({ attributes }: AttributeHistoryPanelProps) {
  const selectId = useId();
  const headingId = useId();
  const [selectedId, setSelectedId] = useState('');
  const selected = attributes.find((attribute) => attribute.attributeId === selectedId);
  const active = selected ?? attributes[0];
  const historyQuery = useAttributeHistory(active?.attributeId);

  if (!active) {
    return null;
  }

  const history = historyQuery.data;

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 id={headingId} className="text-lg font-semibold">
            Histórico por semestre
          </h2>
          <p className="text-small text-muted-foreground">
            Logro combinado del AG en cada semestre frente a la meta vigente en ese momento.
          </p>
        </div>
        <div className="w-full max-w-xs space-y-2">
          <Label htmlFor={selectId}>Atributo del Graduado</Label>
          <Select
            id={selectId}
            value={active.attributeId}
            onChange={(event) => {
              setSelectedId(event.target.value);
            }}
          >
            {attributes.map((attribute) => (
              <option key={attribute.attributeId} value={attribute.attributeId}>
                {attribute.attributeCode} · {attribute.attributeName}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {historyQuery.isPending ? (
        <LoadingState message="Cargando histórico…" />
      ) : historyQuery.isError || !history ? (
        <ErrorState
          title="No se pudo cargar el histórico"
          message={getHistoryErrorMessage(historyQuery.error)}
          onRetry={() => {
            void historyQuery.refetch();
          }}
        />
      ) : history.points.length === 0 ? (
        <EmptyState
          icon={<LineChartIcon className="h-6 w-6" aria-hidden="true" />}
          title="Este AG aún no tiene resultados en ningún semestre"
          description="Cuando se calculen resultados aparecerán aquí por semestre."
        />
      ) : (
        <>
          {history.points.length === 1 && (
            <p className="text-small text-muted-foreground" role="status">
              Solo hay un semestre con resultados: la serie se completará con los siguientes.
            </p>
          )}
          <div
            role="img"
            aria-label={describeSeries(history.attributeCode, history.points)}
            style={{ height: CHART_HEIGHT }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={[...history.points]}
                margin={{ top: 8, right: 24, bottom: 8, left: 0 }}
                accessibilityLayer={false}
              >
                <CartesianGrid vertical={false} stroke="var(--color-border)" />
                <XAxis
                  dataKey="semesterCode"
                  stroke="var(--color-muted-foreground)"
                  fontSize={12}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(value: number) => `${value} %`}
                  stroke="var(--color-muted-foreground)"
                  fontSize={12}
                  width={48}
                />
                <Tooltip formatter={(value) => formatPercent(Number(value))} />
                <Line
                  name="Logro combinado"
                  dataKey="combinedAchievement"
                  type="monotone"
                  stroke="var(--color-chart-1)"
                  strokeWidth={2}
                  dot={{ r: 4, fill: 'var(--color-chart-1)' }}
                  isAnimationActive={false}
                />
                <Line
                  name="Meta"
                  dataKey="target"
                  type="stepAfter"
                  stroke="var(--color-chart-3)"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <ul className="flex flex-wrap gap-4 text-small text-muted-foreground">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block h-0.5 w-6 bg-chart-1" />
              Logro combinado (línea continua)
            </li>
            <li className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-block w-6 border-t-2 border-dashed border-chart-3"
              />
              Meta (línea discontinua)
            </li>
          </ul>

          <table className="w-full text-sm">
            <caption className="sr-only">
              Resultados por semestre de {history.attributeCode} · {history.attributeName}
            </caption>
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th scope="col" className="py-1.5 pr-2 font-medium">
                  Semestre
                </th>
                <th scope="col" className="py-1.5 pr-2 text-right font-medium">
                  Logro combinado
                </th>
                <th scope="col" className="py-1.5 pr-2 text-right font-medium">
                  Meta
                </th>
                <th scope="col" className="py-1.5 font-medium">
                  Estado
                </th>
              </tr>
            </thead>
            <tbody>
              {history.points.map((point) => (
                <tr key={point.semesterCode} className="border-b border-border last:border-0">
                  <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                    {point.semesterCode}
                  </th>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {formatPercent(point.combinedAchievement)}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {formatPercent(point.target)}
                  </td>
                  <td className="py-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <StatusBadge status={point.meetsTarget ? 'MET' : 'NOT_MET'} />
                      {point.incomplete && (
                        <StatusBadge status="RETURNED" label="Medición incompleta" />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
