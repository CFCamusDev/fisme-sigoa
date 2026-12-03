import type { SurveyResultItem } from '@sigoa/shared';

const percentageFormatter = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });
const countFormatter = new Intl.NumberFormat('es-PE');

export function formatPercentage(value: number): string {
  return `${percentageFormatter.format(value)} %`;
}

export function formatCount(value: number): string {
  return countFormatter.format(value);
}

export function itemTitle(item: Pick<SurveyResultItem, 'code' | 'statement'>): string {
  return item.code ? `${item.code} · ${item.statement}` : item.statement;
}

/** Text alternative of an item chart for screen readers (sistema de diseño §8). */
export function itemChartLabel(item: SurveyResultItem): string {
  const parts = item.levels.map(
    (level) =>
      `${level.label}: ${formatPercentage(level.percentage)} (${formatCount(level.count)})`,
  );
  return `Gráfico de barras de ${itemTitle(item)}. ${parts.join('; ')}.`;
}

export function truncateLabel(label: string, max = 24): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}
