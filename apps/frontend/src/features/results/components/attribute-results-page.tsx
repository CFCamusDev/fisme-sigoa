import { useId, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { RefreshCw, BarChart3 } from 'lucide-react';
import { Can } from '@/components/common/can';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/common/loading-state';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSemesters } from '@/features/parameters';
import { ApiError } from '@/lib/api-error';
import { formatDateTime } from '@/lib/date';
import {
  useAttributeResults,
  useAttributesBelowTarget,
  useRecalculateAttributeResults,
} from '../hooks';
import { RESULT_COLUMNS, resultColumnLabel } from '../lib/result-columns';
import { AttributeHistoryPanel } from './attribute-history-panel';
import { AttributeResultParameters } from './attribute-result-parameters';
import { BelowTargetAlert } from './below-target-alert';
import { buildImprovementActionPath } from './improvement-action-path';
import { FlowTourButton, TourPreviewSlot, tourAnchor } from '@/features/onboarding';

const PERCENT_FORMATTER = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

function formatPercent(value: number | null): string {
  return value === null ? 'Sin medición' : `${PERCENT_FORMATTER.format(value)} %`;
}

function getResultsErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return 'No tienes permiso para ver los resultados por AG.';
    }
    if (error.status === 404) {
      return 'El semestre seleccionado no existe.';
    }
    if (error.status === 409) {
      return error.message;
    }
  }
  return 'No se pudieron cargar los resultados. Inténtalo nuevamente.';
}

function getRecalculateErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 409) {
    // El servidor explica la causa en español (versión desactualizada, cerrado, sin Anexo 11…).
    return (
      error.message.trim() ||
      'Los resultados cambiaron o no se pueden recalcular; revísalos y recalcula de nuevo.'
    );
  }
  return 'No se pudo recalcular. Inténtalo nuevamente.';
}

export function AttributeResultsPage() {
  const semesterSelectId = useId();
  const [selectedSemesterId, setSelectedSemesterId] = useState('');
  const semestersQuery = useSemesters();
  const semesters = semestersQuery.data?.items ?? [];
  const activeSemester =
    semesters.find((semester) => semester.id === selectedSemesterId) ?? semesters[0];
  const resultsQuery = useAttributeResults(activeSemester?.code);
  const recalculate = useRecalculateAttributeResults();
  const router = useRouter();

  const data = resultsQuery.data;
  // La consulta de AG bajo la meta solo lee lo guardado: espera a que la principal lo persista.
  const belowTargetQuery = useAttributesBelowTarget(activeSemester?.code, (data?.version ?? 0) > 0);
  const pending = Math.max(
    0,
    ...(data?.results.map((row) => row.parametersSnapshot.pendingMeasurements) ?? []),
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Resultados por AG"
        description="Logro directo, indirecto y combinado de cada Atributo del Graduado por semestre."
        actions={<FlowTourButton screen="/resultados" />}
      />

      {semestersQuery.isPending ? (
        <LoadingState message="Cargando semestres…" />
      ) : semestersQuery.isError ? (
        <ErrorState
          title="No se pudieron cargar los semestres"
          message="Inténtalo nuevamente."
          onRetry={() => {
            void semestersQuery.refetch();
          }}
        />
      ) : !activeSemester ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" aria-hidden="true" />}
          title="Aún no hay semestres registrados"
          description="Registra un semestre en Configuración para consultar sus resultados."
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground">
            <div className="w-full max-w-xs space-y-2">
              <Label htmlFor={semesterSelectId}>Semestre</Label>
              <Select
                id={semesterSelectId}
                value={activeSemester.id}
                onChange={(event) => {
                  recalculate.reset();
                  setSelectedSemesterId(event.target.value);
                }}
              >
                {semesters.map((semester) => (
                  <option key={semester.id} value={semester.id}>
                    {semester.code}
                  </option>
                ))}
              </Select>
            </div>
            {data && (
              <div className="flex flex-1 flex-wrap items-center gap-3 text-small text-muted-foreground">
                <span>Versión {data.version}</span>
                {data.calculatedAt && <span>Calculado el {formatDateTime(data.calculatedAt)}</span>}
                {data.closed && <StatusBadge status="CLOSED" />}
              </div>
            )}
            <Can permission="resultado.recalcular" scope="GLOBAL">
              <Button
                type="button"
                variant="outline"
                disabled={!data || data.closed || recalculate.isPending}
                onClick={() => {
                  if (data) {
                    recalculate.mutate({ semester: data.semesterCode, baseVersion: data.version });
                  }
                }}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                {recalculate.isPending ? 'Recalculando…' : 'Recalcular resultados'}
              </Button>
            </Can>
          </div>

          {recalculate.isError && (
            <Alert variant="warning">
              <AlertDescription>{getRecalculateErrorMessage(recalculate.error)}</AlertDescription>
            </Alert>
          )}

          {resultsQuery.isPending ? (
            <LoadingState message="Cargando resultados…" />
          ) : resultsQuery.isError || !data ? (
            <ErrorState
              title="No se pudieron cargar los resultados"
              message={getResultsErrorMessage(resultsQuery.error)}
              onRetry={() => {
                void resultsQuery.refetch();
              }}
            />
          ) : data.version === 0 ? (
            <TourPreviewSlot id="columns-results" columns={RESULT_COLUMNS}>
              <EmptyState
                icon={<BarChart3 className="h-6 w-6" aria-hidden="true" />}
                title="Aún no hay mediciones para calcular en este semestre"
                description="Cuando una medición directa esté revisada, sus resultados aparecerán aquí."
              />
            </TourPreviewSlot>
          ) : (
            <>
              {pending > 0 && (
                <Alert variant="warning">
                  <AlertDescription>
                    {pending === 1
                      ? '1 medición revisada aún no tiene el Anexo 11 generado y no aporta al logro directo.'
                      : `${pending} mediciones revisadas aún no tienen el Anexo 11 generado y no aportan al logro directo.`}
                  </AlertDescription>
                </Alert>
              )}
              {belowTargetQuery.isError ? (
                <Alert variant="warning">
                  <AlertDescription>
                    No se pudo verificar qué AG no cumplen la meta.{' '}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void belowTargetQuery.refetch();
                      }}
                    >
                      Reintentar
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : belowTargetQuery.data ? (
                <div {...tourAnchor('results-unmet-alert')}>
                  <BelowTargetAlert
                    items={belowTargetQuery.data.items}
                    onCreateAction={(item) => {
                      router.history.push(
                        buildImprovementActionPath({
                          attributeResultId: item.attributeResultId,
                          attributeId: item.attributeId,
                          semester: data.semesterCode,
                        }),
                      );
                    }}
                  />
                </div>
              ) : (
                <p className="text-small text-muted-foreground" role="status">
                  Verificando metas…
                </p>
              )}
              <div
                className="rounded-lg border border-border bg-card text-card-foreground"
                {...tourAnchor('results-list')}
              >
                <Table>
                  <caption className="sr-only">
                    Resultados por Atributo del Graduado del semestre {data.semesterCode}
                  </caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">{resultColumnLabel('attribute')}</TableHead>
                      <TableHead scope="col" {...tourAnchor('results-direct-column')}>
                        {resultColumnLabel('direct')}
                      </TableHead>
                      <TableHead scope="col" {...tourAnchor('results-indirect-column')}>
                        {resultColumnLabel('indirect')}
                      </TableHead>
                      <TableHead scope="col" {...tourAnchor('results-combined-column')}>
                        {resultColumnLabel('combined')}
                      </TableHead>
                      <TableHead scope="col" {...tourAnchor('results-goal-column')}>
                        {resultColumnLabel('goal')}
                      </TableHead>
                      <TableHead scope="col">{resultColumnLabel('status')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.results.map((row) => (
                      <TableRow key={row.attributeId}>
                        <TableCell className="align-top">
                          <div className="font-medium text-foreground">{row.attributeCode}</div>
                          <div className="text-small text-muted-foreground">
                            {row.attributeName}
                          </div>
                          <div className="mt-2">
                            <AttributeResultParameters
                              attributeCode={row.attributeCode}
                              snapshot={row.parametersSnapshot}
                            />
                          </div>
                        </TableCell>
                        <TableCell className="align-top">
                          {formatPercent(row.directAchievement)}
                        </TableCell>
                        <TableCell className="align-top">
                          {formatPercent(row.indirectAchievement)}
                        </TableCell>
                        <TableCell className="align-top font-medium">
                          {formatPercent(row.combinedAchievement)}
                        </TableCell>
                        <TableCell className="align-top">{formatPercent(row.target)}</TableCell>
                        <TableCell className="align-top">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge status={row.meetsTarget ? 'MET' : 'NOT_MET'} />
                            {row.incomplete && (
                              <StatusBadge status="RETURNED" label="Medición incompleta" />
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <AttributeHistoryPanel
                attributes={data.results.map((row) => ({
                  attributeId: row.attributeId,
                  attributeCode: row.attributeCode,
                  attributeName: row.attributeName,
                }))}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
