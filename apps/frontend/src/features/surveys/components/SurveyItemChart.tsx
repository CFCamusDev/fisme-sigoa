import type { SurveyResultItem } from '@sigoa/shared';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCount,
  formatPercentage,
  itemChartLabel,
  itemTitle,
  truncateLabel,
} from '../lib/survey-results-format';

export interface SurveyItemChartProps {
  readonly item: SurveyResultItem;
}

const ROW_HEIGHT = 36;

/**
 * One chart card per OE/AG item (CA3, RN-056): bars with the percentage per level, plus the data
 * table below it for screen readers and for the minutes (sistema de diseño §8).
 */
export function SurveyItemChart({ item }: SurveyItemChartProps) {
  const headingId = `survey-item-${item.questionId}`;
  const data = item.levels.map((level) => ({
    label: level.label,
    percentage: level.percentage,
    count: level.count,
  }));

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h4 id={headingId} className="text-sm font-semibold">
        {itemTitle(item)}
      </h4>

      {item.hasResponses ? (
        <div
          role="img"
          aria-label={itemChartLabel(item)}
          style={{ height: data.length * ROW_HEIGHT + 40 }}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              layout="vertical"
              margin={{ top: 4, right: 48, bottom: 4, left: 8 }}
              accessibilityLayer={false}
            >
              <CartesianGrid horizontal={false} stroke="var(--color-border)" />
              <XAxis
                type="number"
                domain={[0, 100]}
                tickFormatter={(value: number) => `${value} %`}
                stroke="var(--color-muted-foreground)"
                fontSize={12}
              />
              <YAxis
                type="category"
                dataKey="label"
                width={150}
                interval={0}
                tickFormatter={(value: string) => truncateLabel(value)}
                stroke="var(--color-muted-foreground)"
                fontSize={12}
              />
              <Bar
                dataKey="percentage"
                fill="var(--color-chart-1)"
                isAnimationActive={false}
                barSize={18}
              >
                <LabelList
                  dataKey="percentage"
                  position="right"
                  formatter={(value: unknown) => formatPercentage(Number(value))}
                  fill="var(--color-card-foreground)"
                  fontSize={12}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Sin respuestas todavía.</p>
      )}

      <table className="w-full text-sm">
        <caption className="sr-only">Datos de {itemTitle(item)}</caption>
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th scope="col" className="py-1.5 pr-2 font-medium">
              Nivel
            </th>
            <th scope="col" className="py-1.5 pr-2 text-right font-medium">
              Respuestas
            </th>
            <th scope="col" className="py-1.5 text-right font-medium">
              Porcentaje
            </th>
          </tr>
        </thead>
        <tbody>
          {item.levels.map((level) => (
            <tr key={level.scaleLevelId} className="border-b border-border last:border-0">
              <th scope="row" className="py-1.5 pr-2 text-left font-normal">
                {level.label}
              </th>
              <td className="py-1.5 pr-2 text-right tabular-nums">{formatCount(level.count)}</td>
              <td className="py-1.5 text-right tabular-nums">
                {formatPercentage(level.percentage)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {item.unanswered > 0 && (
        <p className="text-sm text-muted-foreground">
          {formatCount(item.unanswered)}{' '}
          {item.unanswered === 1 ? 'respondiente no contestó' : 'respondientes no contestaron'} este
          ítem.
        </p>
      )}
    </section>
  );
}
