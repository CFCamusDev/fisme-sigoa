import type { IndicatorResultDto } from '@sigoa/shared';
import { StatusBadge } from '@/components/common/status-badge';

const SCORE_FORMATTER = new Intl.NumberFormat('es-PE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export interface IndicatorResultCellProps {
  readonly result: IndicatorResultDto | undefined;
}

export function IndicatorResultCell({ result }: IndicatorResultCellProps) {
  if (!result || result.normalizedScore === null || result.achieved === null) {
    return <span className="text-xs text-muted-foreground">Sin calcular</span>;
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-sm font-medium tabular-nums">
        {SCORE_FORMATTER.format(result.normalizedScore)}/20
      </span>
      <StatusBadge status={result.achieved ? 'MET' : 'NOT_MET'} />
    </div>
  );
}
