import { useId } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardResponseDto } from '@sigoa/shared';
import { EmptyState } from '@/components/common/empty-state';
import { StatusBadge } from '@/components/common/status-badge';

export interface AttributeAchievementChartProps {
  readonly attributes: NonNullable<DashboardResponseDto['attributeAchievement']>;
  readonly semesterCode: string | null;
}

const PERCENT_FORMATTER = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });
const CHART_HEIGHT = 300;

function formatPercent(value: number): string {
  return `${PERCENT_FORMATTER.format(value)} %`;
}

/**
 * % de logro por AG frente a su meta (CA2). El gráfico va acompañado de una tabla con los mismos
 * datos y de una insignia «Logrado» / «No logrado» con ícono y texto (RNF-036).
 */
export function AttributeAchievementChart({
  attributes,
  semesterCode,
}: AttributeAchievementChartProps) {
  const headingId = useId();
  const summary = attributes
    .map(
      (attribute) =>
        `${attribute.code}: logro ${formatPercent(attribute.combinedAchievement)}, meta ${formatPercent(attribute.target)}`,
    )
    .join('; ');

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-4 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="space-y-1">
        <h2 id={headingId} className="text-lg font-semibold">
          Logro por Atributo del Graduado
        </h2>
        <p className="text-small text-muted-foreground">
          {semesterCode
            ? `Logro combinado del semestre ${semesterCode} frente a la meta de cada AG.`
            : 'Logro combinado frente a la meta de cada AG.'}
        </p>
      </div>

      {attributes.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" aria-hidden="true" />}
          title="Sin resultados de AG"
          description="Todavía no hay resultados calculados para el semestre."
        />
      ) : (
        <>
          <div role="img" aria-label={summary} style={{ height: CHART_HEIGHT }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[...attributes]}
                margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
                accessibilityLayer={false}
              >
                <CartesianGrid vertical={false} stroke="var(--color-border)" />
                <XAxis dataKey="code" stroke="var(--color-muted-foreground)" fontSize={12} />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(value: number) => `${value} %`}
                  stroke="var(--color-muted-foreground)"
                  fontSize={12}
                  width={48}
                />
                <Tooltip formatter={(value) => formatPercent(Number(value))} />
                <Legend />
                <Bar
                  name="Logro combinado"
                  dataKey="combinedAchievement"
                  fill="var(--color-chart-1)"
                  isAnimationActive={false}
                />
                <Bar
                  name="Meta"
                  dataKey="target"
                  fill="var(--color-chart-3)"
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Logro combinado y meta por Atributo del Graduado
              </caption>
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th scope="col" className="py-2 pr-4 font-medium">
                    Atributo
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">
                    Logro combinado
                  </th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">
                    Meta
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Estado
                  </th>
                </tr>
              </thead>
              <tbody>
                {attributes.map((attribute) => (
                  <tr key={attribute.attributeId} className="border-b border-border last:border-0">
                    <td className="py-2 pr-4">
                      {attribute.code} · {attribute.name}
                    </td>
                    <td className="py-2 pr-4 text-right">
                      {formatPercent(attribute.combinedAchievement)}
                      {attribute.incomplete && (
                        <span className="ml-2 text-small text-muted-foreground">(incompleto)</span>
                      )}
                    </td>
                    <td className="py-2 pr-4 text-right">{formatPercent(attribute.target)}</td>
                    <td className="py-2">
                      <StatusBadge status={attribute.meetsTarget ? 'MET' : 'NOT_MET'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
