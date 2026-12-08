import type { CourseMeasurementDetailResponseDto, MeasurementRecordDetailDto } from '@sigoa/shared';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MeasurementRecordRow } from './measurement-record-row';

export interface MeasurementGridProps {
  readonly data: CourseMeasurementDetailResponseDto;
  readonly canRegister: boolean;
  readonly onOpenNotEvaluated?: (record: MeasurementRecordDetailDto) => void;
}

export function MeasurementGrid({ data, canRegister, onOpenNotEvaluated }: MeasurementGridProps) {
  const { instrument, measurement, records } = data;

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card text-card-foreground">
      <Table>
        <TableHeader className="bg-muted text-muted-foreground">
          <TableRow>
            <TableHead>Código</TableHead>
            <TableHead>Estudiante</TableHead>
            <TableHead>Estado</TableHead>
            {instrument.criteria.map((criterion) => (
              <TableHead key={criterion.id}>
                <span className="block font-medium text-foreground">
                  Criterio {criterion.order}
                </span>
                <span className="block max-w-44 truncate text-xs font-normal text-muted-foreground">
                  {criterion.description}
                </span>
              </TableHead>
            ))}
            {instrument.indicators.map((indicator) => (
              <TableHead key={indicator.id}>{indicator.code}</TableHead>
            ))}
            <TableHead>Acciones</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {records.map((record) => (
            <MeasurementRecordRow
              key={record.id}
              measurementId={measurement.id}
              record={record}
              criteria={instrument.criteria}
              indicators={instrument.indicators}
              canRegister={canRegister}
              onOpenNotEvaluated={onOpenNotEvaluated}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
