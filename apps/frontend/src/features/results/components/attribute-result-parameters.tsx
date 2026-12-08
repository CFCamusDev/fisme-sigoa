import type { AttributeResultSnapshotDto } from '@sigoa/shared';

const SOURCE_LABELS = {
  PLAN_ASSESSMENT: 'Plan Assessment aprobado',
  PARAMETERS: 'Parámetros vigentes',
  META_AG: 'Parámetro META_AG',
} as const;

const NUMBER_FORMATTER = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

export interface AttributeResultParametersProps {
  attributeCode: string;
  snapshot: AttributeResultSnapshotDto;
}

/** Parámetros y conteos usados en el cálculo (CA3, RN-005): se muestran tal como se guardaron. */
export function AttributeResultParameters({
  attributeCode,
  snapshot,
}: AttributeResultParametersProps) {
  const { weights, target, thresholds, inputs } = snapshot;

  return (
    <details className="text-small text-muted-foreground">
      <summary className="cursor-pointer font-medium text-foreground">
        Parámetros usados <span className="sr-only">de {attributeCode}</span>
      </summary>
      <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <div>
          <dt className="inline font-medium">Peso directo: </dt>
          <dd className="inline">
            {NUMBER_FORMATTER.format(weights.direct)} % ({SOURCE_LABELS[weights.source]})
          </dd>
        </div>
        <div>
          <dt className="inline font-medium">Peso indirecto: </dt>
          <dd className="inline">{NUMBER_FORMATTER.format(weights.indirect)} %</dd>
        </div>
        <div>
          <dt className="inline font-medium">Meta: </dt>
          <dd className="inline">
            {NUMBER_FORMATTER.format(target.value)} % ({SOURCE_LABELS[target.source]})
          </dd>
        </div>
        <div>
          <dt className="inline font-medium">Umbrales de logrado: </dt>
          <dd className="inline">
            {thresholds.length > 0
              ? thresholds.map((value) => NUMBER_FORMATTER.format(value)).join(', ')
              : 'Sin umbral registrado'}
          </dd>
        </div>
        <div>
          <dt className="inline font-medium">Logro directo: </dt>
          <dd className="inline">
            {NUMBER_FORMATTER.format(inputs.directAchieved)} de{' '}
            {NUMBER_FORMATTER.format(inputs.directEvaluated)} evaluaciones
          </dd>
        </div>
        <div>
          <dt className="inline font-medium">Logro indirecto: </dt>
          <dd className="inline">
            {NUMBER_FORMATTER.format(inputs.indirectAchieved)} de{' '}
            {NUMBER_FORMATTER.format(inputs.indirectAnswered)} respuestas
          </dd>
        </div>
        <div>
          <dt className="inline font-medium">Mediciones consideradas: </dt>
          <dd className="inline">{snapshot.measurementsConsidered}</dd>
        </div>
        <div>
          <dt className="inline font-medium">Encuestas consideradas: </dt>
          <dd className="inline">{snapshot.surveysConsidered}</dd>
        </div>
      </dl>
    </details>
  );
}
