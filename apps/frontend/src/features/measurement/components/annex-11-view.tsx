import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ANNEX_11_INDIRECT_UNAVAILABLE_TEXT, type Annex11ResponseDto } from '@sigoa/shared';
import { ArrowLeft, Download } from 'lucide-react';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePermission } from '@/hooks/use-permission';
import { saveBlobFile } from '@/lib/blob-download';
import { useAnnex11, useCourseMeasurement, useDownloadAnnex11Pdf } from '../hooks';
import { getMeasurementErrorMessage } from '../lib/measurement-error-message';

export interface Annex11ViewProps {
  readonly offeringId: string;
  readonly instrumentId: string;
}

const NUMBER_FORMAT = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

function formatPercentage(value: number | null): string {
  return value === null ? '—' : `${NUMBER_FORMAT.format(value)} %`;
}

interface Annex11ContentProps {
  readonly data: Annex11ResponseDto;
}

function Annex11Content({ data }: Annex11ContentProps) {
  const { general, indicators, students } = data;
  return (
    <div className="space-y-6">
      <dl className="grid gap-x-6 gap-y-2 rounded-md border bg-card p-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Atributo del graduado</dt>
          <dd>{general.attributeName ?? '—'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Curso</dt>
          <dd>{general.courseName}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Ciclo y currículo</dt>
          <dd>{general.cycleAndCurriculum}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Evidencia</dt>
          <dd>{general.evidence}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Docente</dt>
          <dd>{general.teacherName ?? 'Sin docente asignado'}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Semestre</dt>
          <dd>{general.semesterCode}</dd>
        </div>
      </dl>

      <section aria-labelledby="annex-11-results" className="space-y-2">
        <h2 id="annex-11-results" className="text-lg font-semibold">
          Resultados por indicador
        </h2>
        <p className="text-sm text-muted-foreground">
          Umbral de logro: {NUMBER_FORMAT.format(data.threshold)}/20 · Meta: {data.goal} %
        </p>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Indicador</TableHead>
              <TableHead className="text-right">Logrados</TableHead>
              <TableHead className="text-right">No logrados</TableHead>
              <TableHead className="text-right">Evaluados</TableHead>
              <TableHead className="text-right">Porcentaje</TableHead>
              <TableHead>Meta</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {indicators.map((indicator) => (
              <TableRow key={indicator.indicatorId}>
                <TableCell className="font-medium">{indicator.code}</TableCell>
                <TableCell className="text-right">{indicator.achievedCount}</TableCell>
                <TableCell className="text-right">{indicator.notAchievedCount}</TableCell>
                <TableCell className="text-right">{indicator.evaluatedCount}</TableCell>
                <TableCell className="text-right">
                  {formatPercentage(indicator.percentage)}
                </TableCell>
                <TableCell>
                  {indicator.percentage === null ? (
                    <span className="text-muted-foreground">Sin evaluados</span>
                  ) : (
                    <StatusBadge status={indicator.percentage >= data.goal ? 'MET' : 'NOT_MET'} />
                  )}
                </TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell className="font-medium">Medición indirecta</TableCell>
              {data.indirect ? (
                <TableCell colSpan={5}>{formatPercentage(data.indirect.percentage)}</TableCell>
              ) : (
                <TableCell colSpan={5} className="text-muted-foreground">
                  {ANNEX_11_INDIRECT_UNAVAILABLE_TEXT}
                </TableCell>
              )}
            </TableRow>
          </TableBody>
        </Table>
      </section>

      <section aria-labelledby="annex-11-students" className="space-y-2">
        <h2 id="annex-11-students" className="text-lg font-semibold">
          Registro por estudiante
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>N.º</TableHead>
              <TableHead>Estudiante</TableHead>
              {indicators.map((indicator) => (
                <TableHead key={indicator.indicatorId} className="text-right">
                  {indicator.code}
                </TableHead>
              ))}
              <TableHead>Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {students.map((student) => (
              <TableRow key={student.studentId}>
                <TableCell>{student.number}</TableCell>
                <TableCell>
                  {student.fullName}
                  <span className="block text-xs text-muted-foreground">{student.code}</span>
                </TableCell>
                {indicators.map((indicator) => {
                  const score = student.scores.find(
                    (item) => item.indicatorId === indicator.indicatorId,
                  );
                  return (
                    <TableCell key={indicator.indicatorId} className="text-right">
                      {score?.normalizedScore == null
                        ? '—'
                        : NUMBER_FORMAT.format(score.normalizedScore)}
                    </TableCell>
                  );
                })}
                <TableCell>
                  <StatusBadge status={student.status} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}

export function Annex11View({ offeringId, instrumentId }: Annex11ViewProps) {
  const { allowed: canDownload } = usePermission('documento.descargar', 'OWN');
  const measurementQuery = useCourseMeasurement(offeringId, instrumentId);
  const measurementId = measurementQuery.data?.measurement.id ?? '';
  const annexQuery = useAnnex11(measurementId);
  const downloadMutation = useDownloadAnnex11Pdf();
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const backLink = (
    <Button asChild variant="outline" size="sm">
      <Link
        to="/cursos-semestre/$offeringId/medicion/$instrumentId"
        params={{ offeringId, instrumentId }}
      >
        <ArrowLeft className="mr-1.5 size-4" aria-hidden="true" />
        Volver a la medición
      </Link>
    </Button>
  );

  async function handleDownload() {
    setDownloadError(null);
    try {
      const { blob, fileName } = await downloadMutation.mutateAsync(measurementId);
      saveBlobFile(blob, fileName);
    } catch (error) {
      setDownloadError(
        getMeasurementErrorMessage(error, 'No se pudo descargar el PDF del Anexo 11.'),
      );
    }
  }

  const header = (
    <PageHeader
      title="Anexo 11. Procesamiento de la medición"
      description="Logro por indicador calculado con el umbral vigente al revisar la medición."
      actions={
        <div className="flex flex-wrap gap-2">
          {backLink}
          {canDownload && annexQuery.data ? (
            <Button
              type="button"
              size="sm"
              disabled={downloadMutation.isPending}
              onClick={() => void handleDownload()}
            >
              <Download className="mr-1.5 size-4" aria-hidden="true" />
              {downloadMutation.isPending ? 'Generando PDF…' : 'Descargar PDF'}
            </Button>
          ) : null}
        </div>
      }
    />
  );

  if (measurementQuery.isPending || (measurementId !== '' && annexQuery.isPending)) {
    return <LoadingState message="Cargando el Anexo 11…" />;
  }

  const failure = measurementQuery.isError ? measurementQuery.error : annexQuery.error;
  if (failure) {
    const refetch = measurementQuery.isError ? measurementQuery.refetch : annexQuery.refetch;
    const isConflict = 'status' in failure && failure.status === 409;
    return (
      <div className="space-y-6">
        {header}
        {isConflict ? (
          <EmptyState
            title="El Anexo 11 aún no está disponible"
            description={getMeasurementErrorMessage(
              failure,
              'La medición debe estar revisada para generar el Anexo 11.',
            )}
          />
        ) : (
          <ErrorState
            title="No se pudo cargar el Anexo 11"
            message={getMeasurementErrorMessage(
              failure,
              'Ocurrió un error al consultar el procesamiento de la medición.',
            )}
            onRetry={() => void refetch()}
          />
        )}
      </div>
    );
  }

  if (!annexQuery.data) {
    return <LoadingState message="Cargando el Anexo 11…" />;
  }

  return (
    <div className="space-y-6">
      {header}
      {downloadError ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {downloadError}
        </div>
      ) : null}
      {annexQuery.data.indicators.length === 0 ? (
        <EmptyState
          title="La medición no tiene indicadores"
          description="Define los indicadores del instrumento para procesar el Anexo 11."
        />
      ) : (
        <Annex11Content data={annexQuery.data} />
      )}
    </div>
  );
}
