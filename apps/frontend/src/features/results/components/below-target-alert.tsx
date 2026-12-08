import { AlertTriangle } from 'lucide-react';
import type { AttributeBelowTargetDto } from '@sigoa/shared';
import { Can } from '@/components/common/can';
import { StatusBadge } from '@/components/common/status-badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

const NUMBER_FORMATTER = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

function formatPoints(value: number): string {
  return `${NUMBER_FORMATTER.format(value)} ${value === 1 ? 'punto' : 'puntos'}`;
}

export interface BelowTargetAlertProps {
  readonly items: readonly AttributeBelowTargetDto[];
  /** Abre el formulario de la acción de mejora con el AG y el resultado de origen (CA2). */
  readonly onCreateAction: (item: AttributeBelowTargetDto) => void;
}

/** Alerta de los AG que no cumplen su meta, con acceso a crear la acción de mejora (RF-062). */
export function BelowTargetAlert({ items, onCreateAction }: BelowTargetAlertProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <Alert variant="warning">
      <AlertTriangle aria-hidden="true" />
      <AlertTitle>
        {items.length === 1
          ? '1 Atributo del Graduado no cumple la meta'
          : `${items.length} Atributos del Graduado no cumplen la meta`}
      </AlertTitle>
      <AlertDescription>
        <ul className="mt-2 space-y-3">
          {items.map((item) => (
            <li
              key={item.attributeResultId}
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="font-medium">
                  {item.attributeCode} · {item.attributeName}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-small">
                  <StatusBadge status="NOT_MET" label="No cumple la meta" />
                  <span>
                    {NUMBER_FORMATTER.format(item.combinedAchievement)} % frente a una meta de{' '}
                    {NUMBER_FORMATTER.format(item.target)} %. Faltan {formatPoints(item.shortfall)}.
                  </span>
                  {item.incomplete && <StatusBadge status="RETURNED" label="Medición incompleta" />}
                </div>
              </div>
              <Can permission="accion_mejora.editar" scope="GLOBAL">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onCreateAction(item);
                  }}
                >
                  Crear acción de mejora
                  <span className="sr-only"> para {item.attributeCode}</span>
                </Button>
              </Can>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
